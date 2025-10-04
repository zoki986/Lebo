using Microsoft.Extensions.Caching.Memory;
using Umbraco.Cms.Core.Models.PublishedContent;

namespace Lebo.Services
{
    public interface IImageOptimizationService
    {
        string GetOptimizedImageUrl(string originalUrl, int? width = null, int? height = null, int quality = 80, string? format = null);
        string GetResponsiveImageSrcSet(string originalUrl, int[] widths, int quality = 80, string? format = null);
        string GetPlaceholderUrl(string originalUrl, int width = 20, int height = 20);
        Task<bool> WarmImageAsync(string imageUrl, int[] sizes, CancellationToken cancellationToken = default);
        void ClearImageCache();
        ImageOptimizationStats GetOptimizationStats();
    }

    public class ImageOptimizationStats
    {
        public int CachedUrls { get; set; }
        public int TotalRequests { get; set; }
        public int CacheHits { get; set; }
        public double CacheHitRatio => TotalRequests > 0 ? (double)CacheHits / TotalRequests : 0;
    }

    public class ImageOptimizationService : IImageOptimizationService
    {
        private readonly IMemoryCache _cache;
        private readonly IHttpClientFactory _httpClientFactory;
        private readonly ILogger<ImageOptimizationService> _logger;
        private readonly string _cacheKeyPrefix = "img_opt_";
        private int _totalRequests = 0;
        private int _cacheHits = 0;

        public ImageOptimizationService(
            IMemoryCache cache,
            IHttpClientFactory httpClientFactory,
            ILogger<ImageOptimizationService> logger)
        {
            _cache = cache;
            _httpClientFactory = httpClientFactory;
            _logger = logger;
        }

        public string GetOptimizedImageUrl(string originalUrl, int? width = null, int? height = null, int quality = 80, string? format = null)
        {
            Interlocked.Increment(ref _totalRequests);

            var cacheKey = $"{_cacheKeyPrefix}{originalUrl}_{width}_{height}_{quality}_{format}";
            
            if (_cache.TryGetValue(cacheKey, out string? cachedUrl))
            {
                Interlocked.Increment(ref _cacheHits);
                return cachedUrl!;
            }

            var optimizedUrl = BuildOptimizedUrl(originalUrl, width, height, quality, format);
            
            // Cache for 1 hour
            _cache.Set(cacheKey, optimizedUrl, TimeSpan.FromHours(1));
            
            return optimizedUrl;
        }

        public string GetResponsiveImageSrcSet(string originalUrl, int[] widths, int quality = 80, string? format = null)
        {
            var srcSetParts = widths.Select(width => 
                $"{GetOptimizedImageUrl(originalUrl, width, null, quality, format)} {width}w"
            );
            
            return string.Join(", ", srcSetParts);
        }

        public string GetPlaceholderUrl(string originalUrl, int width = 20, int height = 20)
        {
            return GetOptimizedImageUrl(originalUrl, width, height, 30);
        }

        public async Task<bool> WarmImageAsync(string imageUrl, int[] sizes, CancellationToken cancellationToken = default)
        {
            try
            {
                using var httpClient = _httpClientFactory.CreateClient();
                httpClient.Timeout = TimeSpan.FromSeconds(30);

                var tasks = sizes.Select(async size =>
                {
                    try
                    {
                        var optimizedUrl = GetOptimizedImageUrl(imageUrl, size, null, 80);
                        
                        // Use HEAD request to warm cache without downloading
                        using var request = new HttpRequestMessage(HttpMethod.Head, optimizedUrl);
                        var response = await httpClient.SendAsync(request, cancellationToken);
                        
                        if (response.IsSuccessStatusCode)
                        {
                            _logger.LogDebug("Warmed image: {Url} at size {Size}", imageUrl, size);
                            return true;
                        }
                        else
                        {
                            _logger.LogWarning("Failed to warm image: {Url} at size {Size} - Status: {Status}", 
                                imageUrl, size, response.StatusCode);
                            return false;
                        }
                    }
                    catch (Exception ex)
                    {
                        _logger.LogWarning(ex, "Exception warming image: {Url} at size {Size}", imageUrl, size);
                        return false;
                    }
                });

                var results = await Task.WhenAll(tasks);
                return results.All(r => r);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to warm image: {Url}", imageUrl);
                return false;
            }
        }

        public void ClearImageCache()
        {
            // Note: IMemoryCache doesn't have a direct way to clear by prefix
            // In a production environment, consider using IDistributedCache with Redis
            // For now, we'll rely on cache expiration
            _logger.LogInformation("Image optimization cache clear requested (relies on expiration)");
        }

        public ImageOptimizationStats GetOptimizationStats()
        {
            return new ImageOptimizationStats
            {
                TotalRequests = _totalRequests,
                CacheHits = _cacheHits,
                CachedUrls = 0 // Would need custom cache implementation to track this
            };
        }

        private string BuildOptimizedUrl(string originalUrl, int? width, int? height, int quality, string? format)
        {
            try
            {
                var uri = new Uri(originalUrl, UriKind.RelativeOrAbsolute);
                
                // If it's a relative URL, make it absolute
                if (!uri.IsAbsoluteUri)
                {
                    uri = new Uri(new Uri("https://localhost"), originalUrl);
                }

                var uriBuilder = new UriBuilder(uri);
                var query = System.Web.HttpUtility.ParseQueryString(uriBuilder.Query);

                // Add optimization parameters
                if (width.HasValue)
                    query["width"] = width.Value.ToString();
                
                if (height.HasValue)
                    query["height"] = height.Value.ToString();
                
                query["quality"] = quality.ToString();
                
                if (!string.IsNullOrEmpty(format))
                    query["format"] = format;

                // Add cache busting and optimization hints
                query["mode"] = "crop"; // Umbraco ImageSharp parameter
                query["anchor"] = "center"; // Center crop
                
                uriBuilder.Query = query.ToString();
                
                // Return relative URL if original was relative
                if (!originalUrl.StartsWith("http"))
                {
                    return uriBuilder.Path + "?" + uriBuilder.Query;
                }
                
                return uriBuilder.ToString();
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to build optimized URL for: {OriginalUrl}", originalUrl);
                return originalUrl; // Fallback to original URL
            }
        }
    }
}
