<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<style>
    * { font-family: 'DejaVu Sans', sans-serif; }
    body { font-size: 10.5px; color: #1a1a1a; line-height: 1.45; margin: 22px 28px; }
    h1 { font-size: 15px; text-align: center; margin: 0 0 2px; }
    .sub { text-align: center; font-size: 10px; color: #555; margin-bottom: 14px; }
    .event { border: 1px solid #999; margin: 10px 0; page-break-inside: avoid; }
    .event-head { background: #f0ede6; padding: 6px 10px; font-size: 11.5px; font-weight: bold; }
    .event-head .time { color: #8a6d33; }
    .event-body { padding: 6px 10px; }
    .row { margin: 2px 0; }
    .label { color: #666; font-size: 9.5px; text-transform: uppercase; letter-spacing: .04em; }
    table { width: 100%; border-collapse: collapse; margin: 4px 0; }
    th, td { border: 1px solid #bbb; padding: 3px 6px; text-align: left; font-size: 9.5px; }
    th { background: #faf8f2; }
    .warn { color: #a33; font-weight: bold; }
    .meta { font-size: 9px; color: #666; margin-top: 10px; }
</style>
</head>
<body>

<h1>ЛИСТ ДНЯ — {{ \Carbon\Carbon::parse($date)->translatedFormat('d F Y, l') }}</h1>
<p class="sub">{{ $restaurantName ?? 'Все рестораны' }} · событий: {{ $bookings->count() }} · сформировано {{ now()->format('d.m.Y H:i') }}</p>

@forelse ($bookings as $b)
<div class="event">
    <div class="event-head">
        <span class="time">{{ substr($b->start_time, 0, 5) }}–{{ substr($b->end_time, 0, 5) === '23:59' ? '24:00' : substr($b->end_time, 0, 5) }}</span>
        · {{ $b->restaurant?->name }} / {{ $b->eventSpace?->name ?? 'зал не указан' }}
        · {{ $typeLabels[$b->event_type] ?? $b->event_type }} {{ $b->public_id }}
    </div>
    <div class="event-body">
        <p class="row">
            <span class="label">Заказчик:</span> {{ $b->customer?->name }} ({{ $b->customer?->phone }})
            · <span class="label">Мест:</span> {{ $b->seatsTotal() }} ({{ $b->seats }} гостевых{{ $b->podium_seats > 0 ? ' + подиум '.$b->podium_seats : '' }})
            · <span class="label">Столов:</span> {{ $b->tablesCount() }}
            @if ($b->menuVersion) · <span class="label">Меню:</span> {{ $b->menuVersion->menu?->name }} (v{{ $b->menuVersion->version }}) @endif
        </p>

        @if ($b->services->isNotEmpty())
        <p class="row"><span class="label">Услуги:</span> {{ $b->services->pluck('name')->implode(', ') }}</p>
        @endif

        @if ($b->shifts->isNotEmpty())
        <table>
            <tr><th>Официант</th><th>Телефон</th><th>Столов</th><th>Подиум</th></tr>
            @foreach ($b->shifts as $shift)
            <tr>
                <td>{{ $shift->waiter?->name }}</td>
                <td>{{ $shift->waiter?->phone }}</td>
                <td>{{ $shift->tables_assigned }}</td>
                <td>{{ $shift->serves_podium ? 'да' : '' }}</td>
            </tr>
            @endforeach
        </table>
        @else
        <p class="row warn">Официанты не назначены — закрыть {{ $b->tablesCount() }} столов!</p>
        @endif

        @if ($b->clientGoods->isNotEmpty())
        <p class="row">
            <span class="label">Товары клиента:</span>
            {{ $b->clientGoods->map(fn ($g) => $g->name.' '.$g->quantity.' '.$g->unit.($g->is_counted ? ' (под счет)' : '').($g->received_at ? '' : ' — НЕ ПРИНЯТО'))->implode('; ') }}
        </p>
        @endif

        @if ($b->balance() > 0)
        <p class="row"><span class="label">К оплате на событии:</span> <b>{{ number_format($b->balance(), 0, ',', ' ') }} ₸</b></p>
        @endif
        @if ($b->comment)
        <p class="row"><span class="label">Комментарий:</span> {{ $b->comment }}</p>
        @endif
    </div>
</div>
@empty
<p style="text-align:center; padding:30px 0; color:#666">На эту дату подтвержденных событий нет.</p>
@endforelse

<p class="meta">В лист дня входят подтвержденные и проведенные события. Между событиями зала — технический перерыв {{ $gapMinutes }} минут.</p>

</body>
</html>
