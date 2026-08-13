<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<style>
    * { font-family: 'DejaVu Sans', sans-serif; }
    body { font-size: 11px; color: #1a1a1a; line-height: 1.5; margin: 24px 32px; }
    h1 { font-size: 15px; text-align: center; margin: 0 0 2px; }
    .sub { text-align: center; font-size: 10px; color: #555; margin-bottom: 16px; }
    h2 { font-size: 12px; margin: 14px 0 6px; }
    table { width: 100%; border-collapse: collapse; margin: 6px 0; }
    th, td { border: 1px solid #999; padding: 5px 8px; text-align: left; font-size: 10.5px; }
    th { background: #f0ede6; }
    .num { text-align: right; }
    .total td { font-weight: bold; background: #faf8f2; }
    .result td { font-weight: bold; font-size: 11.5px; }
    .status { text-align: center; padding: 6px 10px; margin: 10px 0; border: 1px solid #c9a84c; background: #faf6ea; font-size: 10.5px; }
    .sign-table td { border: none; padding: 24px 8px 4px; width: 50%; vertical-align: bottom; }
    .sign-line { border-top: 1px solid #333; padding-top: 4px; font-size: 9.5px; color: #444; }
    .meta { font-size: 9.5px; color: #666; }
</style>
</head>
<body>

<h1>ОТЧЕТ ПО БАНКЕТУ {{ $booking->public_id }}</h1>
<p class="sub">
    {{ $restaurant->name }} · {{ $booking->eventSpace?->name ?? 'зал не указан' }} ·
    {{ $booking->date->format('d.m.Y') }},
    {{ substr($booking->start_time, 0, 5) }}–{{ substr($booking->end_time, 0, 5) === '23:59' ? '24:00' : substr($booking->end_time, 0, 5) }} ·
    {{ $booking->seatsTotal() }} мест · заказчик: {{ $booking->customer?->name }}
</p>

<h2>1. Выручка</h2>
<table>
    <tr><th>Строка</th><th class="num">Сумма, ₸</th></tr>
    <tr><td>Меню ({{ $booking->seatsTotal() }} мест{{ $booking->price_per_seat ? ' × '.number_format((float) $booking->price_per_seat, 0, ',', ' ').' ₸' : '' }})</td>
        <td class="num">{{ number_format((float) $report->revenue_menu, 0, ',', ' ') }}</td></tr>
    @if ((float) $report->revenue_services > 0)
    <tr><td>Услуги</td><td class="num">{{ number_format((float) $report->revenue_services, 0, ',', ' ') }}</td></tr>
    @endif
    @if ((float) $report->discount_total > 0)
    <tr><td>Скидка{{ $booking->discount_reason ? ' ('.$booking->discount_reason.')' : '' }}</td>
        <td class="num">−{{ number_format((float) $report->discount_total, 0, ',', ' ') }}</td></tr>
    @endif
    @if ((float) $report->penalties_total > 0)
    <tr><td>Штрафы за бой имущества</td><td class="num">{{ number_format((float) $report->penalties_total, 0, ',', ' ') }}</td></tr>
    @endif
    @if ((float) $report->revenue_extra > 0)
    <tr><td>Прочие начисления</td><td class="num">{{ number_format((float) $report->revenue_extra, 0, ',', ' ') }}</td></tr>
    @endif
    <tr class="total"><td>Итого выручка</td><td class="num">{{ number_format((float) $report->revenue_total, 0, ',', ' ') }}</td></tr>
</table>

<h2>2. Затраты</h2>
<table>
    <tr><th>Строка</th><th class="num">Сумма, ₸</th></tr>
    <tr>
        <td>Себестоимость продуктов {{ (float) $report->cogs_actual > 0 ? '(по выдачам со склада)' : '(плановая, по нормам)' }}</td>
        <td class="num">{{ number_format((float) $report->cogs_actual > 0 ? (float) $report->cogs_actual : (float) $report->cogs_plan, 0, ',', ' ') }}</td>
    </tr>
    <tr><td>Персонал (официанты по сменам + повара по ставке)</td><td class="num">{{ number_format((float) $report->staff_cost, 0, ',', ' ') }}</td></tr>
    @if ((float) $report->other_direct > 0)
    <tr><td>Прямые расходы банкета</td><td class="num">{{ number_format((float) $report->other_direct, 0, ',', ' ') }}</td></tr>
    @endif
    <tr><td>Доля фиксированных затрат месяца (аренда, ФОТ, коммунальные)</td><td class="num">{{ number_format((float) $report->allocated_fixed, 0, ',', ' ') }}</td></tr>
</table>

<h2>3. Результат</h2>
<table>
    <tr class="result">
        <td>Валовая прибыль (Gross margin)</td>
        <td class="num">{{ number_format((float) $report->gross_margin, 0, ',', ' ') }} ₸</td>
    </tr>
    <tr class="result">
        <td>Чистая прибыль (Net profit, после фиксированных)</td>
        <td class="num">{{ number_format((float) $report->net_profit, 0, ',', ' ') }} ₸</td>
    </tr>
</table>
<p class="meta">Gross показывает качество меню и цены; Net — вклад банкета в бизнес после доли постоянных затрат.
Метод аллокации: {{ ($company->settings['allocation_method'] ?? 'per_banquet') === 'revenue_share' ? 'пропорционально выручке' : 'поровну между банкетами месяца' }}.</p>

@if ($booking->balance() > 0)
<div class="status">Открытый остаток по оплате: <b>{{ number_format($booking->balance(), 0, ',', ' ') }} ₸</b> — числится дебиторской задолженностью клиента.</div>
@endif

<div class="status">
    Статус отчета: <b>{{ ['DRAFT' => 'ЧЕРНОВИК', 'SUBMITTED' => 'НА УТВЕРЖДЕНИИ', 'APPROVED' => 'УТВЕРЖДЕН'][$report->status] ?? $report->status }}</b>
    @if ($report->approved_at) · утвержден {{ $report->approved_at->format('d.m.Y H:i') }} @endif
</div>

<table class="sign-table">
    <tr>
        <td><div class="sign-line">Отчет составил (администратор): {{ $booking->manager?->name ?? '____________' }}</div></td>
        <td><div class="sign-line">Утвердил (владелец): {{ $owner?->name ?? '____________' }}</div></td>
    </tr>
</table>

<p class="meta" style="margin-top:10px">Сформировано {{ now()->format('d.m.Y H:i') }} · Toi Group Banquet System · изменения утвержденного отчета возможны только через переоткрытие владельцем с записью в аудит-лог.</p>

</body>
</html>
