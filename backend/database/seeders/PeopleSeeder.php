<?php

namespace Database\Seeders;

use App\Models\Company;
use App\Models\Employee;
use App\Models\Payroll;
use App\Models\Restaurant;
use Illuminate\Database\Seeder;

class PeopleSeeder extends Seeder
{
    public function run(): void
    {
        mt_srand(20260812);
        $company = Company::first();
        $restaurants = Restaurant::all();

        $firstNames = ['Айдана', 'Арман', 'Бек', 'Дана', 'Ерасыл', 'Жания', 'Инкар', 'Карим', 'Лаура', 'Мади',
            'Нурлан', 'Оксана', 'Руслан', 'Сабина', 'Тимур', 'Улжан', 'Фарида', 'Чингиз', 'Эльдар', 'Юлия',
            'Алишер', 'Балжан', 'Виктор', 'Гаухар', 'Дмитрий', 'Елена', 'Женис', 'Зарина'];
        $lastNames = ['Ахметов', 'Бекова', 'Волков', 'Габдуллин', 'Дюсембаев', 'Ержанова', 'Жумабеков', 'Зайцева',
            'Ибраев', 'Ким', 'Ли', 'Мухамеджанова', 'Нурпеисов', 'Омарова', 'Петров', 'Рахимова',
            'Сулейменов', 'Ткаченко', 'Умарова', 'Цой'];

        // position => [salary min, salary max, count per restaurant]
        $staffPlan = [
            'RESTAURANT_MANAGER' => [550000, 750000, 1],
            'CHEF' => [700000, 950000, 1],
            'SOUS_CHEF' => [450000, 550000, 1],
            // Официанты — не штат: сдельная оплата за стол через waiter_shifts.
            'COOK' => [280000, 380000, 3],
            'BARTENDER' => [250000, 330000, 1],
            'CASHIER' => [220000, 260000, 1],
            'HOSTESS' => [200000, 250000, 1],
        ];

        $usedNames = [];
        $makeName = function () use ($firstNames, $lastNames, &$usedNames) {
            do {
                $name = $firstNames[mt_rand(0, count($firstNames) - 1)].' '.$lastNames[mt_rand(0, count($lastNames) - 1)];
            } while (isset($usedNames[$name]));
            $usedNames[$name] = true;

            return $name;
        };

        foreach ($restaurants as $restaurant) {
            foreach ($staffPlan as $position => [$min, $max, $count]) {
                for ($i = 0; $i < $count; $i++) {
                    Employee::create([
                        'company_id' => $company->id,
                        'restaurant_id' => $restaurant->id,
                        'name' => $makeName(),
                        'position' => $position,
                        'phone' => '+7 (70'.mt_rand(0, 8).') '.mt_rand(100, 999).'-'.sprintf('%02d', mt_rand(0, 99)).'-'.sprintf('%02d', mt_rand(0, 99)),
                        'email' => null,
                        'hire_date' => now()->subDays(mt_rand(90, 1200))->toDateString(),
                        'salary_type' => 'monthly',
                        'base_salary' => round(mt_rand($min, $max) / 10000) * 10000,
                        'status' => mt_rand(1, 100) <= 94 ? 'ACTIVE' : 'ON_LEAVE',
                    ]);
                }
            }
        }

        // Head office staff
        foreach ([
            ['GENERAL_MANAGER', 1200000], ['ACCOUNTANT', 600000], ['WAREHOUSE_MANAGER', 450000], ['WAREHOUSE_MANAGER', 420000],
        ] as [$position, $salary]) {
            Employee::create([
                'company_id' => $company->id,
                'restaurant_id' => null,
                'name' => $makeName(),
                'position' => $position,
                'phone' => '+7 (701) '.mt_rand(100, 999).'-'.sprintf('%02d', mt_rand(0, 99)).'-'.sprintf('%02d', mt_rand(0, 99)),
                'hire_date' => now()->subDays(mt_rand(300, 1500))->toDateString(),
                'salary_type' => 'monthly',
                'base_salary' => $salary,
                'status' => 'ACTIVE',
            ]);
        }

        // Payroll history: last 3 full months paid, current month pending.
        $employees = Employee::where('status', '!=', 'TERMINATED')->get();
        for ($m = 3; $m >= 0; $m--) {
            $period = now()->subMonthsNoOverflow($m)->startOfMonth();
            $isCurrent = $m === 0;

            foreach ($employees as $employee) {
                $bonus = mt_rand(1, 100) <= 30 ? round(mt_rand(10000, 60000) / 5000) * 5000 : 0;
                $penalty = mt_rand(1, 100) <= 8 ? round(mt_rand(5000, 20000) / 5000) * 5000 : 0;
                $advance = mt_rand(1, 100) <= 20 ? round(mt_rand(30000, 100000) / 10000) * 10000 : 0;
                $final = (float) $employee->base_salary + $bonus - $penalty - $advance;

                Payroll::create([
                    'company_id' => $company->id,
                    'restaurant_id' => $employee->restaurant_id,
                    'employee_id' => $employee->id,
                    'period' => $period->toDateString(),
                    'base_salary' => $employee->base_salary,
                    'bonuses' => $bonus,
                    'penalties' => $penalty,
                    'advances' => $advance,
                    'adjustments' => 0,
                    'final_salary' => $final,
                    'status' => $isCurrent ? 'PENDING' : 'PAID',
                    'payment_date' => $isCurrent ? null : $period->copy()->addMonth()->addDays(4)->toDateString(),
                ]);
            }
        }
    }
}
