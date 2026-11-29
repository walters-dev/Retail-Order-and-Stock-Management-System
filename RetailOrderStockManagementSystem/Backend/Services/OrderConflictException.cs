namespace RetailOrderStockManagementSystem.Backend.Services;

public sealed class OrderConflictException(string message) : Exception(message);
