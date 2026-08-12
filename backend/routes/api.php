<?php

use App\Http\Controllers\Api\AccountController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\DebtController;
use App\Http\Controllers\Api\EmployeeController;
use App\Http\Controllers\Api\EventCrmController;
use App\Http\Controllers\Api\InventoryController;
use App\Http\Controllers\Api\MediaController;
use App\Http\Controllers\Api\MenuController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\PayrollController;
use App\Http\Controllers\Api\Public\PublicBookingController;
use App\Http\Controllers\Api\Public\PublicRestaurantController;
use App\Http\Controllers\Api\PurchaseOrderController;
use App\Http\Controllers\Api\ExportController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\RestaurantAdminController;
use App\Http\Controllers\Api\SearchController;
use App\Http\Controllers\Api\SettingsController;
use App\Http\Controllers\Api\StockTransferController;
use App\Http\Controllers\Api\SupplierController;
use App\Http\Controllers\Api\TransactionController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\WriteOffController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Public API (landing site)
|--------------------------------------------------------------------------
*/
Route::prefix('public')->group(function () {
    Route::get('/restaurants', [PublicRestaurantController::class, 'index']);
    Route::get('/restaurants/{slug}', [PublicRestaurantController::class, 'show']);
    Route::get('/restaurants/{slug}/availability', [PublicRestaurantController::class, 'availability']);

    Route::middleware('throttle:public-forms')->group(function () {
        Route::post('/bookings', [PublicBookingController::class, 'store']);
        Route::post('/contact', [PublicBookingController::class, 'contact']);
    });
});

/*
|--------------------------------------------------------------------------
| Auth
|--------------------------------------------------------------------------
*/
Route::middleware('throttle:login')->group(function () {
    Route::post('/login', [AuthController::class, 'login']);
    Route::post('/forgot-password', [AuthController::class, 'forgotPassword']);
    Route::post('/reset-password', [AuthController::class, 'resetPassword']);
});

/*
|--------------------------------------------------------------------------
| Dashboard API (Sanctum protected)
|--------------------------------------------------------------------------
*/
Route::middleware(['auth:sanctum', 'throttle:api'])->group(function () {
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);

    // Overview & analytics
    Route::get('/dashboard/overview', [DashboardController::class, 'overview']);
    Route::get('/dashboard/revenue', [DashboardController::class, 'revenue']);
    Route::get('/dashboard/restaurant-performance', [DashboardController::class, 'restaurantPerformance']);
    Route::get('/dashboard/restaurants/{restaurant}', [DashboardController::class, 'restaurantDetail']);
    Route::get('/dashboard/sales', [DashboardController::class, 'sales']);

    Route::get('/dashboard/attention', [DashboardController::class, 'attention']);

    // Sales orders (checks)
    Route::get('/orders', [\App\Http\Controllers\Api\OrderController::class, 'index']);
    Route::post('/orders', [\App\Http\Controllers\Api\OrderController::class, 'store']);
    Route::get('/orders/{order}', [\App\Http\Controllers\Api\OrderController::class, 'show']);
    Route::put('/orders/{order}/items', [\App\Http\Controllers\Api\OrderController::class, 'updateItems']);
    Route::post('/orders/{order}/close', [\App\Http\Controllers\Api\OrderController::class, 'close']);
    Route::post('/orders/{order}/refund', [\App\Http\Controllers\Api\OrderController::class, 'refund']);
    Route::post('/orders/{order}/cancel', [\App\Http\Controllers\Api\OrderController::class, 'cancel']);

    // Cash shifts
    Route::get('/shifts', [\App\Http\Controllers\Api\CashShiftController::class, 'index']);
    Route::post('/shifts', [\App\Http\Controllers\Api\CashShiftController::class, 'open']);
    Route::get('/shifts/{shift}', [\App\Http\Controllers\Api\CashShiftController::class, 'show']);
    Route::post('/shifts/{shift}/close', [\App\Http\Controllers\Api\CashShiftController::class, 'close']);
    Route::post('/shifts/{shift}/movements', [\App\Http\Controllers\Api\CashShiftController::class, 'addMovement']);

    // Goods receipts & purchase requests
    Route::get('/goods-receipts', [\App\Http\Controllers\Api\GoodsReceiptController::class, 'index']);
    Route::post('/goods-receipts', [\App\Http\Controllers\Api\GoodsReceiptController::class, 'store']);
    Route::get('/goods-receipts/{receipt}', [\App\Http\Controllers\Api\GoodsReceiptController::class, 'show']);
    Route::get('/purchase-requests', [\App\Http\Controllers\Api\PurchaseRequestController::class, 'index']);
    Route::post('/purchase-requests', [\App\Http\Controllers\Api\PurchaseRequestController::class, 'store']);
    Route::get('/purchase-requests/{purchaseRequest}', [\App\Http\Controllers\Api\PurchaseRequestController::class, 'show']);
    Route::post('/purchase-requests/{purchaseRequest}/status', [\App\Http\Controllers\Api\PurchaseRequestController::class, 'changeStatus']);

    // Inventory counts
    Route::get('/inventory-counts', [\App\Http\Controllers\Api\InventoryCountController::class, 'index']);
    Route::post('/inventory-counts', [\App\Http\Controllers\Api\InventoryCountController::class, 'store']);
    Route::get('/inventory-counts/{count}', [\App\Http\Controllers\Api\InventoryCountController::class, 'show']);
    Route::put('/inventory-counts/{count}/items', [\App\Http\Controllers\Api\InventoryCountController::class, 'updateItems']);
    Route::post('/inventory-counts/{count}/complete', [\App\Http\Controllers\Api\InventoryCountController::class, 'complete']);
    Route::post('/inventory-counts/{count}/cancel', [\App\Http\Controllers\Api\InventoryCountController::class, 'cancel']);

    // Production
    Route::get('/production', [\App\Http\Controllers\Api\ProductionController::class, 'index']);
    Route::post('/production', [\App\Http\Controllers\Api\ProductionController::class, 'store']);
    Route::get('/production/semi-finished', [\App\Http\Controllers\Api\ProductionController::class, 'semiFinished']);
    Route::put('/production/recipes/{product}', [\App\Http\Controllers\Api\ProductionController::class, 'saveRecipe']);
    Route::post('/production/{batch}/complete', [\App\Http\Controllers\Api\ProductionController::class, 'complete']);

    // Expense workflow + account transfers
    Route::post('/transactions/{transaction}/approve', [TransactionController::class, 'approve']);
    Route::post('/transactions/{transaction}/reject', [TransactionController::class, 'reject']);
    Route::post('/transactions/{transaction}/pay', [TransactionController::class, 'pay']);
    Route::post('/accounts/transfer', [AccountController::class, 'transfer']);

    // Event financials
    Route::post('/events/{event}/payments', [\App\Http\Controllers\Api\EventPaymentController::class, 'store']);
    Route::get('/events/{event}/profitability', [\App\Http\Controllers\Api\EventPaymentController::class, 'profitability']);
    Route::get('/event-profitability-ranking', [\App\Http\Controllers\Api\EventPaymentController::class, 'ranking']);

    // Budgets
    Route::get('/budgets', [\App\Http\Controllers\Api\BudgetController::class, 'index']);
    Route::post('/budgets', [\App\Http\Controllers\Api\BudgetController::class, 'upsert']);

    // Reports
    Route::get('/reports/pnl', [ReportController::class, 'pnl']);
    Route::get('/reports/pnl-details', [ReportController::class, 'pnlDetails']);
    Route::get('/reports/cash-forecast', [ReportController::class, 'cashForecast']);
    Route::get('/reports/menu-engineering', [ReportController::class, 'menuEngineering']);
    Route::get('/reports/food-cost-variance', [ReportController::class, 'foodCostVariance']);
    Route::get('/reports/daily', [ReportController::class, 'daily']);
    Route::get('/reports/cash-flow', [ReportController::class, 'cashFlow']);
    Route::get('/reports/comparison', [ReportController::class, 'comparison']);
    Route::get('/reports/write-offs', [ReportController::class, 'writeOffs']);
    Route::get('/reports/inventory-value', [ReportController::class, 'inventoryValue']);

    // CSV exports — same scope, period and gate as the screen they come from
    Route::get('/exports/{dataset}', ExportController::class)
        ->whereIn('dataset', ['pnl', 'cash-flow', 'restaurants', 'transactions', 'inventory', 'payroll', 'events', 'purchases', 'write-offs']);

    // Finance
    Route::get('/transactions', [TransactionController::class, 'index']);
    Route::post('/transactions', [TransactionController::class, 'store']);
    Route::put('/transactions/{transaction}', [TransactionController::class, 'update']);
    Route::delete('/transactions/{transaction}', [TransactionController::class, 'destroy']);
    Route::get('/transaction-categories', [TransactionController::class, 'categories']);

    Route::get('/accounts', [AccountController::class, 'index']);
    Route::post('/accounts', [AccountController::class, 'store']);
    Route::put('/accounts/{account}', [AccountController::class, 'update']);

    Route::get('/debts', [DebtController::class, 'index']);
    Route::post('/debts', [DebtController::class, 'store']);
    Route::post('/debts/{debt}/pay', [DebtController::class, 'pay']);

    // Inventory
    Route::get('/warehouses', [InventoryController::class, 'warehouses']);
    Route::get('/inventory/categories', [InventoryController::class, 'categories']);
    Route::get('/inventory/products', [InventoryController::class, 'products']);
    Route::post('/inventory/products', [InventoryController::class, 'storeProduct']);
    Route::put('/inventory/products/{product}', [InventoryController::class, 'updateProduct']);
    Route::get('/inventory/movements', [InventoryController::class, 'movements']);
    Route::post('/inventory/adjust', [InventoryController::class, 'adjust']);

    // Purchases
    Route::get('/purchases', [PurchaseOrderController::class, 'index']);
    Route::post('/purchases', [PurchaseOrderController::class, 'store']);
    Route::get('/purchases/{purchase}', [PurchaseOrderController::class, 'show']);
    Route::put('/purchases/{purchase}', [PurchaseOrderController::class, 'update']);
    Route::post('/purchases/{purchase}/status', [PurchaseOrderController::class, 'changeStatus']);

    // Suppliers
    Route::get('/suppliers', [SupplierController::class, 'index']);
    Route::post('/suppliers', [SupplierController::class, 'store']);
    Route::put('/suppliers/{supplier}', [SupplierController::class, 'update']);
    Route::delete('/suppliers/{supplier}', [SupplierController::class, 'destroy']);

    // Stock transfers
    Route::get('/transfers', [StockTransferController::class, 'index']);
    Route::post('/transfers', [StockTransferController::class, 'store']);
    Route::get('/transfers/{transfer}', [StockTransferController::class, 'show']);
    Route::post('/transfers/{transfer}/status', [StockTransferController::class, 'changeStatus']);

    // Write-offs
    Route::get('/write-offs', [WriteOffController::class, 'index']);
    Route::post('/write-offs', [WriteOffController::class, 'store']);
    Route::get('/write-offs/{writeOff}', [WriteOffController::class, 'show']);

    // Menu & Food Cost
    Route::get('/menu/categories', [MenuController::class, 'categories']);
    Route::get('/menu/items', [MenuController::class, 'index']);
    Route::post('/menu/items', [MenuController::class, 'store']);
    Route::get('/menu/items/{menuItem}', [MenuController::class, 'show']);
    Route::put('/menu/items/{menuItem}', [MenuController::class, 'update']);
    Route::delete('/menu/items/{menuItem}', [MenuController::class, 'destroy']);

    // HR
    Route::get('/employees', [EmployeeController::class, 'index']);
    Route::post('/employees', [EmployeeController::class, 'store']);
    Route::put('/employees/{employee}', [EmployeeController::class, 'update']);
    Route::delete('/employees/{employee}', [EmployeeController::class, 'destroy']);

    Route::get('/payroll', [PayrollController::class, 'index']);
    Route::post('/payroll/generate', [PayrollController::class, 'generate']);
    Route::put('/payroll/{payroll}', [PayrollController::class, 'update']);
    Route::post('/payroll/{payroll}/pay', [PayrollController::class, 'pay']);

    // Events CRM
    Route::get('/events', [EventCrmController::class, 'index']);
    Route::get('/events/calendar', [EventCrmController::class, 'calendar']);
    Route::get('/events/{event}', [EventCrmController::class, 'show']);
    Route::put('/events/{event}', [EventCrmController::class, 'update']);

    // Restaurants admin
    Route::get('/restaurants', [RestaurantAdminController::class, 'index']);
    Route::post('/restaurants', [RestaurantAdminController::class, 'store']);
    Route::get('/restaurants/{restaurantId}', [RestaurantAdminController::class, 'show']);
    Route::put('/restaurants/{restaurantId}', [RestaurantAdminController::class, 'update']);
    Route::post('/restaurants/{restaurantId}/archive', [RestaurantAdminController::class, 'archive']);
    Route::post('/restaurants/{restaurantId}/restore', [RestaurantAdminController::class, 'restore']);
    Route::post('/restaurants/{restaurantId}/spaces', [RestaurantAdminController::class, 'storeEventSpace']);
    Route::put('/restaurants/{restaurantId}/spaces/{spaceId}', [RestaurantAdminController::class, 'updateEventSpace']);

    // Users & settings
    Route::get('/users', [UserController::class, 'index']);
    Route::get('/users/roles', [UserController::class, 'roles']);
    Route::post('/users', [UserController::class, 'store']);
    Route::put('/users/{user}', [UserController::class, 'update']);
    Route::delete('/users/{user}', [UserController::class, 'destroy']);

    Route::get('/settings/company', [SettingsController::class, 'company']);
    Route::put('/settings/company', [SettingsController::class, 'updateCompany']);
    Route::get('/contact-messages', [SettingsController::class, 'contactMessages']);
    Route::put('/contact-messages/{message}', [SettingsController::class, 'updateContactMessage']);
    Route::get('/audit-logs', [SettingsController::class, 'auditLogs']);

    // Notifications & search
    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::post('/notifications/read-all', [NotificationController::class, 'markAllRead']);
    Route::post('/notifications/{notification}/read', [NotificationController::class, 'markRead']);
    Route::get('/search', SearchController::class);

    // Media upload
    Route::post('/media', [MediaController::class, 'store']);
});
