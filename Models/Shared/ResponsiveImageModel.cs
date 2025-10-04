namespace Lebo.Models.Shared
{
    public class ResponsiveImageModel
    {
        public required string ImageUrl { get; set; }
        public required string FullSizeUrl { get; set; }
        public string? Alt { get; set; }
        public string? Caption { get; set; }
        public string? CssClass { get; set; }
        public string Loading { get; set; } = "lazy";
        public bool ShowCaption { get; set; } = false;
        public int? Width { get; set; }
        public int? Height { get; set; }
    }
}
