<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class EventBooking extends Model
{
    use SoftDeletes;

    /**
     * Стадии лида: NEW → CONTACTED → VISITED → AGREED (либо LOST).
     * CONFIRMED достигается только регистрацией депозита — дата занята
     * после депозита (§5.2). Дальше COMPLETED или CANCELLED (депозит удержан).
     */
    public const STATUSES = ['NEW', 'CONTACTED', 'VISITED', 'AGREED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'LOST'];

    /** Стадии до депозита: свободно переключаются администратором. */
    public const LEAD_STATUSES = ['NEW', 'CONTACTED', 'VISITED', 'AGREED'];

    public const TERMINAL_STATUSES = ['COMPLETED', 'CANCELLED', 'LOST'];

    public const EVENT_TYPES = [
        'WEDDING', 'ANNIVERSARY', 'KUDALYK', 'AS', 'BIRTHDAY', 'CORPORATE',
        'BANQUET', 'BUSINESS_DINNER', 'PRIVATE_DINNER', 'PRESENTATION', 'OTHER',
    ];

    /** Источники лида (§4 Lead). */
    public const SOURCES = ['instagram', 'facebook', '2gis', 'referral', 'returning', 'website', 'phone', 'other'];

    protected $fillable = [
        'public_id', 'company_id', 'restaurant_id', 'event_space_id', 'customer_id',
        'date', 'start_time', 'end_time', 'duration_hours', 'duration_minutes',
        'guests', 'seats', 'podium_seats', 'price_per_seat', 'banquet_menu_version_id',
        'event_type', 'source',
        'related_group_id', 'options', 'comment', 'status', 'cancelled_reason', 'cancelled_at',
        // Убыток по вине администратора: закуп сделан без 50% предоплаты (ТЗ, Этап 3).
        'admin_fault', 'admin_fault_note', 'admin_fault_loss', 'admin_fault_user_id',
        'purchase_done_at', 'guests_locked_at',
        'estimated_budget', 'agreed_amount', 'discount_amount', 'discount_percent',
        'discount_reason', 'discount_by', 'deposit', 'final_amount',
        'manager_id', 'help_choose',
    ];

    protected $casts = [
        'date' => 'date:Y-m-d',
        'options' => 'array',
        'help_choose' => 'boolean',
        'estimated_budget' => 'decimal:2',
        'agreed_amount' => 'decimal:2',
        'price_per_seat' => 'decimal:2',
        'discount_amount' => 'decimal:2',
        'discount_percent' => 'decimal:2',
        'deposit' => 'decimal:2',
        'final_amount' => 'decimal:2',
        'admin_fault' => 'boolean',
        'admin_fault_loss' => 'decimal:2',
        'purchase_done_at' => 'date:Y-m-d',
        'guests_locked_at' => 'datetime',
        'cancelled_at' => 'datetime',
    ];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function eventSpace(): BelongsTo
    {
        return $this->belongsTo(EventSpace::class);
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function manager(): BelongsTo
    {
        return $this->belongsTo(User::class, 'manager_id');
    }

    public function payments()
    {
        return $this->hasMany(EventPayment::class);
    }

    public function menuVersion(): BelongsTo
    {
        return $this->belongsTo(BanquetMenuVersion::class, 'banquet_menu_version_id');
    }

    public function report()
    {
        return $this->hasOne(BanquetReport::class);
    }

    public function shifts()
    {
        return $this->hasMany(WaiterShift::class);
    }

    /** Открытая дебиторка по мероприятию: остаток, который клиент должен. */
    public function receivable()
    {
        return $this->hasOne(Debt::class, 'reference_id')
            ->where('reference_type', static::class)
            ->where('type', 'receivable')
            ->whereNot('status', 'PAID');
    }

    /** Сдельная выплата поварам за этот банкет (§11.5). */
    public function cookPayout()
    {
        return $this->hasOne(CookPayout::class);
    }

    public function services()
    {
        return $this->hasMany(EventBookingService::class);
    }

    public function clientGoods()
    {
        return $this->hasMany(ClientGood::class);
    }

    /** Столов на банкете: места ÷ мест за столом ресторана (12/14), подиум отдельно. */
    public function tablesCount(): int
    {
        $perTable = max((int) ($this->restaurant->seats_per_table ?? 12), 1);

        return (int) ceil(((int) ($this->seats ?? $this->guests)) / $perTable);
    }

    /* ------------------------------------------------ Инвойс (§5.4, §5.10) - */

    /** Оплачиваемые места: гостевые + подиум. Платят за места, не за явку. */
    public function seatsTotal(): int
    {
        return (int) ($this->seats ?? $this->guests) + (int) $this->podium_seats;
    }

    /** База инвойса: места × цена за место, либо согласованная сумма вручную. */
    public function baseAmount(): float
    {
        if ($this->price_per_seat !== null) {
            return round($this->seatsTotal() * (float) $this->price_per_seat, 2);
        }

        return (float) ($this->agreed_amount ?? 0);
    }

    /** Скидка — отдельная строка инвойса, никогда не «зашита» в цену (§5.10). */
    public function discountValue(): float
    {
        if ((float) $this->discount_amount > 0) {
            return (float) $this->discount_amount;
        }
        if ($this->discount_percent !== null && (float) $this->discount_percent > 0) {
            return round($this->baseAmount() * (float) $this->discount_percent / 100, 2);
        }

        return 0.0;
    }

    /** Услуги-допы: fixed / per_person / percent, по снапшотам привязки (§4 Service). */
    public function servicesTotal(): float
    {
        return round($this->services->sum(fn (EventBookingService $s) => $s->totalFor($this)), 2);
    }

    public function invoiceTotal(): float
    {
        return round(max(round($this->baseAmount() - $this->discountValue(), 2), 0.0) + $this->servicesTotal(), 2);
    }

    /** Получено деньгами: депозит + закупочный + финальный, минус возвраты. */
    public function paidTotal(): float
    {
        $received = (float) $this->payments->whereIn('type', ['deposit', 'purchasing', 'final'])->sum('amount');
        $refunded = (float) $this->payments->where('type', 'refund')->sum('amount');

        return round($received - $refunded, 2);
    }

    /** Остаток долга клиента. Может оставаться открытым после события (§5.3). */
    public function balance(): float
    {
        return round($this->invoiceTotal() - $this->paidTotal(), 2);
    }

    /** Закупочный платеж получен — заявленные места уменьшать нельзя (§5.4). */
    public function hasPurchasingPayment(): bool
    {
        return $this->payments()->where('type', 'purchasing')->exists();
    }

    /** Стоимость подарочных услуг (фуршет от ресторана) — расход банкета. */
    public function giftCost(): float
    {
        return round($this->services->where('is_gift', true)->sum(fn (EventBookingService $s) => (float) $s->gift_cost), 2);
    }

    /**
     * Сумма сервисного сбора, покрывающего бой имущества (ТЗ, Этап 7):
     * «сервисный сбор — 10к, заранее брать денег с клиента на случай, если
     * будет сломано какое-либо имущество ресторана. Не возвращается.
     * А если сломано больше 10к, то после банкета с клиента берутся еще деньги».
     */
    public function damageCoverAmount(): float
    {
        return round(
            $this->services
                ->where('covers_damage', true)
                ->sum(fn (EventBookingService $s) => $s->totalFor($this)),
            2
        );
    }

    /** Получено по конкретной фазе оплаты. */
    public function paidByPhase(string $phase): float
    {
        return round((float) $this->payments->where('type', $phase)->sum('amount'), 2);
    }

    /** Наличные, полученные администратором, но не переданные владельцу. */
    public function cashOnHand(): float
    {
        return round(
            (float) $this->payments->filter(fn (EventPayment $p) => $p->isPendingHandover())->sum('amount'),
            2
        );
    }

    public static function generatePublicId(): string
    {
        $year = now()->format('Y');
        $last = static::withTrashed()->where('public_id', 'like', "EV-{$year}-%")->orderByDesc('id')->first();
        $seq = $last ? ((int) substr($last->public_id, -4)) + 1 : 1;

        return sprintf('EV-%s-%04d', $year, $seq);
    }
}
