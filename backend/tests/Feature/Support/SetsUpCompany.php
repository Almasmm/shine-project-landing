<?php

namespace Tests\Feature\Support;

use App\Models\Account;
use App\Models\Company;
use App\Models\EventSpace;
use App\Models\InventoryProduct;
use App\Models\InventoryStock;
use App\Models\Restaurant;
use App\Models\Supplier;
use App\Models\TransactionCategory;
use App\Models\User;
use App\Models\Warehouse;

trait SetsUpCompany
{
    protected Company $company;

    protected Restaurant $restaurant;

    protected Restaurant $otherRestaurant;

    protected EventSpace $space;

    protected Warehouse $warehouse;

    protected Warehouse $centralWarehouse;

    protected Supplier $supplier;

    protected InventoryProduct $product;

    protected Account $account;

    protected User $owner;

    protected User $accountant;

    protected User $manager;

    protected User $warehouseManager;

    protected function setUpCompany(): void
    {
        $this->company = Company::create(['name' => 'Test Group']);

        $this->restaurant = Restaurant::create([
            'company_id' => $this->company->id,
            'name' => 'Alpha',
            'slug' => 'alpha',
            'capacity' => 100,
            'average_check' => 10000,
            'is_active' => true,
        ]);

        $this->otherRestaurant = Restaurant::create([
            'company_id' => $this->company->id,
            'name' => 'Beta',
            'slug' => 'beta',
            'capacity' => 80,
            'average_check' => 8000,
            'is_active' => true,
        ]);

        $this->space = EventSpace::create([
            'restaurant_id' => $this->restaurant->id,
            'name' => 'Main Hall',
            'capacity' => 50,
            'minimum_guests' => 5,
            'is_active' => true,
        ]);

        $this->warehouse = Warehouse::create([
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'name' => 'Alpha WH',
            'type' => 'restaurant',
        ]);

        $this->centralWarehouse = Warehouse::create([
            'company_id' => $this->company->id,
            'name' => 'Central WH',
            'type' => 'central',
        ]);

        $this->supplier = Supplier::create([
            'company_id' => $this->company->id,
            'name' => 'Meat Supplier',
        ]);

        $this->product = InventoryProduct::create([
            'company_id' => $this->company->id,
            'name' => 'Beef',
            'sku' => 'SKU-1',
            'unit' => 'kg',
            'min_stock' => 5,
            'avg_price' => 5000,
        ]);

        InventoryStock::create([
            'warehouse_id' => $this->warehouse->id,
            'product_id' => $this->product->id,
            'quantity' => 20,
        ]);

        $this->account = Account::create([
            'company_id' => $this->company->id,
            'name' => 'Bank',
            'type' => 'bank',
            'opening_balance' => 1000000,
        ]);

        TransactionCategory::create([
            'company_id' => $this->company->id,
            'name' => 'Products',
            'slug' => 'products',
            'type' => 'expense',
        ]);

        $this->owner = User::create([
            'company_id' => $this->company->id,
            'name' => 'Owner',
            'email' => 'owner@test.kz',
            'password' => 'password',
            'role' => 'OWNER',
        ]);

        $this->accountant = User::create([
            'company_id' => $this->company->id,
            'name' => 'Accountant',
            'email' => 'acc@test.kz',
            'password' => 'password',
            'role' => 'ACCOUNTANT',
        ]);

        $this->manager = User::create([
            'company_id' => $this->company->id,
            'name' => 'Manager',
            'email' => 'mgr@test.kz',
            'password' => 'password',
            'role' => 'RESTAURANT_MANAGER',
        ]);
        $this->manager->restaurants()->sync([$this->restaurant->id]);

        $this->warehouseManager = User::create([
            'company_id' => $this->company->id,
            'name' => 'Warehouse',
            'email' => 'wh@test.kz',
            'password' => 'password',
            'role' => 'WAREHOUSE_MANAGER',
        ]);
    }
}
