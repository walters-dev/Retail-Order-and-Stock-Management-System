using RetailOrderStockManagementSystem.Backend.Enums;
using RetailOrderStockManagementSystem.Backend.Models;

namespace RetailOrderStockManagementSystem.Backend.Repositories;

public interface IOrderRepository
{
    Task<List<Order>> GetAllAsync(OrderStatus.Status? status = null);
    Task<Order?> GetByIdAsync(Guid id);
    Task<T> WithCustomerOrderLockAsync<T>(Guid customerId, Func<Task<T>> operation);
    Task<Order> AddAsync(Order order, CancellationToken cancellationToken = default);
    Task<bool> ConfirmAsync(Guid id, Func<Customer, Order, Task> recalculate,
        CancellationToken cancellationToken = default);
    Task<bool> SetStatusAsync(Guid id, OrderStatus.Status from, OrderStatus.Status to, 
        CancellationToken cancellationToken = default);
}
