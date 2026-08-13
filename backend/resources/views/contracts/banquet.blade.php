<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<style>
    * { font-family: 'DejaVu Sans', sans-serif; }
    body { font-size: 11px; color: #1a1a1a; line-height: 1.55; margin: 24px 32px; }
    h1 { font-size: 16px; text-align: center; margin: 0 0 2px; }
    .sub { text-align: center; font-size: 10px; color: #555; margin-bottom: 18px; }
    h2 { font-size: 12px; margin: 16px 0 6px; }
    table { width: 100%; border-collapse: collapse; margin: 8px 0; }
    th, td { border: 1px solid #999; padding: 5px 8px; text-align: left; font-size: 10.5px; }
    th { background: #f0ede6; }
    .num { text-align: right; }
    .total td { font-weight: bold; background: #faf8f2; }
    .clause { margin: 6px 0; text-align: justify; }
    .important { background: #faf6ea; border: 1px solid #c9a84c; padding: 8px 12px; margin: 12px 0; }
    .sign-table td { border: none; padding: 22px 8px 4px; width: 33%; vertical-align: bottom; }
    .sign-line { border-top: 1px solid #333; padding-top: 4px; font-size: 9.5px; color: #444; }
    .meta { font-size: 10px; color: #555; }
</style>
</head>
<body>

<h1>ДОГОВОР НА ПРОВЕДЕНИЕ БАНКЕТА № {{ $booking->public_id }}</h1>
<p class="sub">г. Астана · {{ now()->format('d.m.Y') }}</p>

<p class="clause">
    {{ $company->legal_name ?? $company->name }} в лице ресторана
    «<b>{{ $restaurant->name }}</b>» ({{ $restaurant->address }}, тел. {{ $restaurant->phone }}),
    именуемый далее «Исполнитель», и
    <b>{{ $customer->name }}</b> (тел. {{ $customer->phone }}), именуемый далее «Заказчик»,
    заключили настоящий договор о проведении мероприятия.
</p>

<h2>1. Мероприятие</h2>
<table>
    <tr><th style="width:40%">Параметр</th><th>Значение</th></tr>
    <tr><td>Тип мероприятия</td><td>{{ $eventTypeLabel }}</td></tr>
    <tr><td>Дата и время</td><td>{{ $booking->date->format('d.m.Y') }}, {{ substr($booking->start_time, 0, 5) }}–{{ substr($booking->end_time, 0, 5) === '23:59' ? '24:00' : substr($booking->end_time, 0, 5) }}</td></tr>
    <tr><td>Зал</td><td>{{ $booking->eventSpace?->name ?? '—' }}</td></tr>
    <tr><td>Количество мест (гостевые + подиум)</td><td>{{ $booking->seatsTotal() }} ({{ $booking->seats }} + {{ $booking->podium_seats }})</td></tr>
    @if ($menuVersion)
    <tr><td>Меню</td><td>{{ $menuVersion->menu->name }} (версия {{ $menuVersion->version }})</td></tr>
    @endif
</table>

@if ($menuVersion && $menuVersion->items->isNotEmpty())
<h2>2. Состав меню</h2>
<table>
    <tr><th>Блюдо</th><th class="num">Тарелок на стол</th><th>Обеспечивает</th></tr>
    @foreach ($menuVersion->items as $item)
    <tr>
        <td>{{ $item->menuItem?->name }}</td>
        <td class="num">{{ $item->plates_per_table }}</td>
        <td>{{ $item->provided_by === 'client' ? 'Заказчик' : 'Исполнитель' }}</td>
    </tr>
    @endforeach
</table>
@endif

<h2>3. Стоимость и порядок оплаты</h2>
<table>
    <tr><th>Строка</th><th class="num">Сумма, ₸</th></tr>
    <tr>
        <td>{{ $booking->price_per_seat ? $booking->seatsTotal().' мест × '.number_format((float) $booking->price_per_seat, 0, ',', ' ').' ₸' : 'Согласованная стоимость' }}</td>
        <td class="num">{{ number_format($booking->baseAmount(), 0, ',', ' ') }}</td>
    </tr>
    @if ($booking->discountValue() > 0)
    <tr>
        <td>Скидка{{ $booking->discount_reason ? ' ('.$booking->discount_reason.')' : '' }}</td>
        <td class="num">−{{ number_format($booking->discountValue(), 0, ',', ' ') }}</td>
    </tr>
    @endif
    @foreach ($booking->services as $svc)
    <tr>
        <td>Услуга: {{ $svc->name }}{{ $svc->type === 'per_person' ? ' ('.number_format((float) $svc->price, 0, ',', ' ').' ₸ × '.$booking->seatsTotal().' мест)' : ($svc->type === 'percent' ? ' ('.rtrim(rtrim(number_format((float) $svc->price, 1, ',', ' '), '0'), ',').'% от счета)' : ($svc->quantity > 1 ? ' × '.$svc->quantity : '')) }}</td>
        <td class="num">{{ number_format($svc->totalFor($booking), 0, ',', ' ') }}</td>
    </tr>
    @endforeach
    <tr class="total"><td>Итого по договору</td><td class="num">{{ number_format($booking->invoiceTotal(), 0, ',', ' ') }}</td></tr>
    @foreach ($booking->payments->whereIn('type', ['deposit', 'purchasing', 'final']) as $p)
    <tr>
        <td class="meta">Оплачено: {{ ['deposit' => 'задаток', 'purchasing' => 'закупочный платеж', 'final' => 'финальный платеж'][$p->type] }} · {{ \Carbon\Carbon::parse($p->date)->format('d.m.Y') }} ({{ $p->method === 'cash' ? 'наличные' : 'терминал' }})</td>
        <td class="num meta">{{ number_format((float) $p->amount, 0, ',', ' ') }}</td>
    </tr>
    @endforeach
    @if ($booking->balance() > 0)
    <tr><td><b>Остаток к оплате</b></td><td class="num"><b>{{ number_format($booking->balance(), 0, ',', ' ') }}</b></td></tr>
    @endif
</table>

<p class="clause">3.1. Оплата производится в три этапа: задаток при бронировании даты;
закупочный платеж не позднее чем за 7 (семь) календарных дней до мероприятия;
финальный платеж — в день проведения мероприятия.</p>
<p class="clause">3.2. Заказчик оплачивает заявленное количество мест независимо от фактической
явки гостей. Увеличение количества мест оплачивается по цене за место, действующей по договору.
Уменьшение заявленного количества мест после внесения закупочного платежа не допускается.</p>

<div class="important">
    <b>4. Задаток.</b> Внесенная Заказчиком при бронировании сумма является задатком
    в соответствии со статьями 337–338 Гражданского кодекса Республики Казахстан.
    При отказе Заказчика от проведения мероприятия задаток <b>не возвращается</b>.
    Перенос даты возможен по согласованию с Исполнителем при наличии свободных дат;
    задаток при этом сохраняется.
</div>

<h2>5. Прочие условия</h2>
<p class="clause">5.1. Продукты и напитки, передаваемые Заказчиком (мясо, алкоголь, напитки и пр.),
принимаются по акту под счет и возвращаются по окончании мероприятия. Ответственность
за качество таких продуктов несет Заказчик.</p>
<p class="clause">5.2. Порча имущества Исполнителя (посуда, текстиль, оборудование) по вине гостей
Заказчика возмещается Заказчиком по восстановительной стоимости.</p>
<p class="clause">5.3. Мероприятие завершается не позднее {{ substr($booking->end_time, 0, 5) === '23:59' ? '24:00' : substr($booking->end_time, 0, 5) }}.
Продление — по согласованию с администратором и при отсутствии последующих событий в зале.</p>

<table class="sign-table">
    <tr>
        <td><div class="sign-line">Заказчик: {{ $customer->name }}</div></td>
        <td><div class="sign-line">Администратор: {{ $booking->manager?->name ?? '____________' }}</div></td>
        <td><div class="sign-line">Владелец: {{ $owner?->name ?? '____________' }}</div></td>
    </tr>
</table>

<p class="meta" style="margin-top:14px">
    Памятка Заказчику: подтвердите количество гостей не позднее чем за 7 дней; передача
    продуктов — накануне мероприятия по согласованию с администратором ({{ $restaurant->phone }});
    вход гостей — за 30 минут до начала.
</p>

</body>
</html>
