<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\EventBooking;
use App\Models\User;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/**
 * Договор банкета в PDF (§5.14): шаблон по ресторану, автозаполнение
 * дат, меню, мест и сумм, пункт о невозвратном задатке (ст. 337–338 ГК РК),
 * подписи заказчика, администратора и владельца.
 */
class ContractController extends Controller
{
    use ResolvesRestaurantScope;

    public function __invoke(Request $request, EventBooking $event)
    {
        Gate::authorize('view-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $event->load(['restaurant', 'eventSpace', 'customer', 'manager', 'payments', 'services', 'menuVersion.menu', 'menuVersion.items.menuItem']);

        $labels = [
            'WEDDING' => 'Свадьба', 'ANNIVERSARY' => 'Юбилей', 'KUDALYK' => 'Кудалык',
            'AS' => 'Ас (поминальный обед)', 'BIRTHDAY' => 'День рождения', 'CORPORATE' => 'Корпоратив',
            'BANQUET' => 'Банкет', 'BUSINESS_DINNER' => 'Деловой ужин', 'PRIVATE_DINNER' => 'Частный ужин',
            'PRESENTATION' => 'Презентация', 'OTHER' => 'Мероприятие',
        ];

        $pdf = Pdf::loadView('contracts.banquet', [
            'booking' => $event,
            'restaurant' => $event->restaurant,
            'customer' => $event->customer,
            'company' => \App\Models\Company::find($event->company_id),
            'menuVersion' => $event->menuVersion,
            'owner' => User::where('company_id', $event->company_id)->where('role', 'OWNER')->first(),
            'eventTypeLabel' => $labels[$event->event_type] ?? $event->event_type,
        ])->setPaper('a4');

        AuditLog::write('contract_generated', EventBooking::class, $event->id, null, ['public_id' => $event->public_id]);

        return $pdf->download("dogovor-{$event->public_id}.pdf");
    }
}
