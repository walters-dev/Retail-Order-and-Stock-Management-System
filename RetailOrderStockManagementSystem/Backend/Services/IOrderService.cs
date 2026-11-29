using RetailOrderStockManagementSystem.Backend.DTOs;
using RetailOrderStockManagementSystem.Backend.Enums;
using RetailOrderStockManagementSystem.Backend.Models;

namespace RetailOrderStockManagementSystem.Backend.Services;

public interface IOrderService
{
    Task<List<OrderResponseAdminDto>> GetAllAsync(OrderStatus.Status? status = null);
    Task<OrderDetailDto?> GetByIdAsync(Guid id);
    Task<OrderResponseStaffDto?> GetByIdForStaffAsync(Guid id);
    Task<OrderDetailDto> CreateAsync(CreateOrderRequestDto dto);
    Task<OrderQuoteDto> QuoteAsync(CreateOrderRequestDto dto);
    Task ConfirmAsync(Guid id, CancellationToken cancellationToken = default);
    Task CompleteAsync(Guid id, CancellationToken cancellationToken = default);
    Task CancelAsync(Guid id, CancellationToken cancellationToken = default);
}
