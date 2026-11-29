using System.Text.Json.Serialization;

namespace RetailOrderStockManagementSystem.Backend.DTOs;

/// <summary>
/// Provides the complete order view, including customer and line details.
/// </summary>
public sealed class OrderDetailDto : OrderResponseAdminDto
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? DiscountRuleName { get; set; }

    public CustomerResponseStaffDto? Customer { get; set; }
    public List<OrderLineDetailDto> Items { get; set; } = new();
}
