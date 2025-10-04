/**
 * Progressive Image Loader - Advanced image loading with WebP support and blur-up effect
 * Optimized for portfolio galleries with smart preloading and caching
 */
class ProgressiveImageLoader {
    constructor() {
        this.cache = new Map();
        this.loadingQueue = [];
        this.currentLoads = 0;
        this.maxConcurrentLoads = 3;
        this.supportsWebP = null;
        
        this.init();
    }

    async init() {
        // Detect WebP support
        this.supportsWebP = await this.detectWebPSupport();
        console.log('WebP support:', this.supportsWebP);
    }

    async detectWebPSupport() {
        return new Promise((resolve) => {
            const webP = new Image();
            webP.onload = webP.onerror = () => {
                resolve(webP.height === 2);
            };
            webP.src = 'data:image/webp;base64,UklGRjoAAABXRUJQVlA4IC4AAACyAgCdASoCAAIALmk0mk0iIiIiIgBoSygABc6WWgAA/veff/0PP8bA//LwYAAA';
        });
    }

    /**
     * Load image with progressive enhancement
     * @param {string} imageUrl - Original image URL
     * @param {HTMLImageElement} targetElement - Target img element
     * @param {string} priority - Loading priority: 'high', 'normal', 'low'
     * @returns {Promise<void>}
     */
    async loadImage(imageUrl, targetElement, priority = 'normal') {
        if (this.cache.has(imageUrl)) {
            // Image already loaded
            const cachedImage = this.cache.get(imageUrl);
            this.applyImageToElement(cachedImage, targetElement);
            return;
        }

        // Add to loading queue
        const loadTask = {
            imageUrl,
            targetElement,
            priority,
            timestamp: Date.now()
        };

        this.addToQueue(loadTask);
    }

    addToQueue(loadTask) {
        // Remove existing task for same image
        this.loadingQueue = this.loadingQueue.filter(task => task.imageUrl !== loadTask.imageUrl);
        
        // Add new task
        this.loadingQueue.push(loadTask);
        
        // Sort by priority
        this.sortQueue();
        
        // Process queue
        this.processQueue();
    }

    sortQueue() {
        const priorityOrder = { 'high': 3, 'normal': 2, 'low': 1 };
        this.loadingQueue.sort((a, b) => {
            const priorityDiff = priorityOrder[b.priority] - priorityOrder[a.priority];
            return priorityDiff !== 0 ? priorityDiff : a.timestamp - b.timestamp;
        });
    }

    processQueue() {
        while (this.currentLoads < this.maxConcurrentLoads && this.loadingQueue.length > 0) {
            const task = this.loadingQueue.shift();
            this.executeLoad(task);
        }
    }

    async executeLoad(task) {
        this.currentLoads++;
        
        try {
            // Generate optimized URLs
            const imageUrls = this.generateOptimizedUrls(task.imageUrl);
            
            // Load with progressive enhancement
            await this.progressiveLoad(imageUrls, task.targetElement);
            
        } catch (error) {
            console.warn('Failed to load image:', task.imageUrl, error);
        } finally {
            this.currentLoads--;
            this.processQueue(); // Process next item
        }
    }

    generateOptimizedUrls(originalUrl) {
        // Extract base URL and parameters
        const url = new URL(originalUrl, window.location.origin);
        
        return {
            // Tiny blur placeholder (very fast)
            placeholder: this.addUrlParams(url, { width: 20, height: 20, quality: 30 }),
            
            // Small version for quick display
            small: this.addUrlParams(url, { width: 400, quality: 70 }),
            
            // Medium version
            medium: this.addUrlParams(url, { width: 800, quality: 80 }),
            
            // Full quality version
            full: originalUrl,
            
            // WebP versions if supported
            webp: this.supportsWebP ? {
                small: this.addUrlParams(url, { width: 400, quality: 70, format: 'webp' }),
                medium: this.addUrlParams(url, { width: 800, quality: 80, format: 'webp' }),
                full: this.addUrlParams(url, { format: 'webp' })
            } : null
        };
    }

    addUrlParams(url, params) {
        const newUrl = new URL(url);
        Object.entries(params).forEach(([key, value]) => {
            newUrl.searchParams.set(key, value);
        });
        return newUrl.toString();
    }

    async progressiveLoad(imageUrls, targetElement) {
        // Step 1: Load tiny placeholder with blur effect
        try {
            await this.loadPlaceholder(imageUrls.placeholder, targetElement);
        } catch (error) {
            console.warn('Failed to load placeholder:', error);
        }

        // Step 2: Load appropriate size based on viewport
        const optimalUrl = this.selectOptimalUrl(imageUrls, targetElement);
        
        try {
            const finalImage = await this.loadFinalImage(optimalUrl);
            this.cache.set(imageUrls.full, finalImage);
            this.applyImageToElement(finalImage, targetElement);
        } catch (error) {
            console.warn('Failed to load final image:', error);
            throw error;
        }
    }

    async loadPlaceholder(placeholderUrl, targetElement) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
                // Apply blur effect
                targetElement.src = placeholderUrl;
                targetElement.style.filter = 'blur(5px)';
                targetElement.style.transition = 'filter 0.3s ease';
                resolve();
            };
            img.onerror = reject;
            img.src = placeholderUrl;
        });
    }

    async loadFinalImage(imageUrl) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = imageUrl;
        });
    }

    selectOptimalUrl(imageUrls, targetElement) {
        // Get element dimensions
        const rect = targetElement.getBoundingClientRect();
        const devicePixelRatio = window.devicePixelRatio || 1;
        const optimalWidth = rect.width * devicePixelRatio;

        // Select best URL based on size and format support
        if (this.supportsWebP && imageUrls.webp) {
            if (optimalWidth <= 400) return imageUrls.webp.small;
            if (optimalWidth <= 800) return imageUrls.webp.medium;
            return imageUrls.webp.full;
        } else {
            if (optimalWidth <= 400) return imageUrls.small;
            if (optimalWidth <= 800) return imageUrls.medium;
            return imageUrls.full;
        }
    }

    applyImageToElement(imageElement, targetElement) {
        targetElement.src = imageElement.src;
        targetElement.style.filter = 'none'; // Remove blur
        targetElement.style.transition = 'filter 0.3s ease';
    }

    /**
     * Preload images in viewport with intersection observer
     */
    observeImages(selector = '.portfolio-image') {
        const images = document.querySelectorAll(selector);
        
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const img = entry.target;
                    const fullUrl = img.getAttribute('data-main-url');
                    
                    if (fullUrl) {
                        this.loadImage(fullUrl, img, 'normal');
                        observer.unobserve(img);
                    }
                }
            });
        }, {
            rootMargin: '100px', // Start loading 100px before visible
            threshold: 0
        });

        images.forEach(img => observer.observe(img));
    }

    /**
     * Clear cache to free memory
     */
    clearCache() {
        this.cache.clear();
        console.log('Progressive image cache cleared');
    }

    /**
     * Get cache statistics
     */
    getCacheStats() {
        return {
            cachedImages: this.cache.size,
            queueLength: this.loadingQueue.length,
            currentLoads: this.currentLoads
        };
    }
}

// Export for use in other modules
window.ProgressiveImageLoader = ProgressiveImageLoader;
