<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppNotification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class NotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = AppNotification::where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereNull('user_id')->orWhere('user_id', $request->user()->id))
            ->when($request->query('unread'), fn ($q) => $q->whereNull('read_at'))
            ->orderByDesc('id');

        $unreadCount = (clone $query)->reorder()->whereNull('read_at')->count();

        return response()->json([
            ...$query->paginate(min((int) $request->query('per_page', 15), 50))->toArray(),
            'unread_count' => $unreadCount,
        ]);
    }

    public function markRead(Request $request, AppNotification $notification): JsonResponse
    {
        abort_unless($notification->company_id === $request->user()->company_id, 404);
        $notification->update(['read_at' => now()]);

        return response()->json(['data' => $notification]);
    }

    public function markAllRead(Request $request): JsonResponse
    {
        AppNotification::where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereNull('user_id')->orWhere('user_id', $request->user()->id))
            ->whereNull('read_at')
            ->update(['read_at' => now()]);

        return response()->json(['message' => 'Все уведомления прочитаны.']);
    }
}
