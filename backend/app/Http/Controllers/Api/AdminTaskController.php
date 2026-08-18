<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Models\AdminTask;
use App\Models\AppNotification;
use App\Models\AuditLog;
use App\Models\EventBooking;
use App\Models\User;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/**
 * Задачи владельца администраторам (новое ТЗ): «Нужно сделать такой панель
 * для администратора, где ставятся задачи от хозяина ресторана».
 *
 * Владелец ставит, меняет и снимает задачи; администратор видит только свои
 * (по своему ресторану или лично на себя) и ведет их до «Выполнено».
 */
class AdminTaskController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-events');
        $user = $request->user();
        $ids = $this->restaurantScope($request);

        $data = $request->validate([
            'status' => ['nullable', 'in:OPEN,IN_PROGRESS,DONE,CANCELLED,ACTIVE'],
            'restaurant_id' => ['nullable', 'integer'],
        ]);

        $tasks = AdminTask::with(['restaurant:id,name', 'assignee:id,name', 'author:id,name', 'booking:id,public_id,date'])
            ->where('company_id', $user->company_id)
            ->when(! $user->isOwner(), fn ($q) => $q->where(
                fn ($sub) => $sub->whereIn('restaurant_id', $ids)->orWhere('assigned_to', $user->id)
            ))
            ->when($data['restaurant_id'] ?? null, fn ($q, $rid) => $q->where('restaurant_id', $rid))
            ->when(($data['status'] ?? null) === 'ACTIVE', fn ($q) => $q->whereIn('status', ['OPEN', 'IN_PROGRESS']))
            ->when(($data['status'] ?? null) && $data['status'] !== 'ACTIVE', fn ($q) => $q->where('status', $data['status']))
            // Просроченные и горящие — наверх; статус важнее даты.
            ->orderByRaw("CASE status WHEN 'OPEN' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END")
            ->orderByRaw('due_date IS NULL')
            ->orderBy('due_date')
            ->orderByDesc('id')
            ->get()
            ->map(fn (AdminTask $t) => [
                ...$t->toArray(),
                'is_overdue' => $t->isOverdue(),
            ]);

        return response()->json([
            'data' => $tasks,
            'totals' => [
                'open' => $tasks->whereIn('status', ['OPEN', 'IN_PROGRESS'])->count(),
                'overdue' => $tasks->where('is_overdue', true)->count(),
                'done' => $tasks->where('status', 'DONE')->count(),
            ],
        ]);
    }

    /** Ставит задачу владелец. */
    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-users'); // владелец сети

        $data = $request->validate([
            'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
            'event_booking_id' => ['nullable', 'integer', 'exists:event_bookings,id'],
            'title' => ['required', 'string', 'max:200'],
            'description' => ['nullable', 'string', 'max:2000'],
            'priority' => ['required', 'in:LOW,NORMAL,HIGH'],
            'due_date' => ['nullable', 'date'],
            'assigned_to' => ['nullable', 'integer', 'exists:users,id'],
        ]);

        $task = AdminTask::create([
            ...$data,
            'company_id' => $request->user()->company_id,
            'status' => 'OPEN',
            'created_by' => $request->user()->id,
        ]);

        $this->notifyAssignee($task, 'Новая задача от владельца: '.$task->title);
        AuditLog::write('admin_task_created', AdminTask::class, $task->id, null, $data);

        return response()->json(['data' => $task->load(['restaurant:id,name', 'assignee:id,name', 'author:id,name'])], 201);
    }

    /**
     * Правки задачи. Владелец меняет что угодно; администратор двигает только
     * статус своей задачи и пишет, что сделано.
     */
    public function update(Request $request, AdminTask $task): JsonResponse
    {
        Gate::authorize('view-events');
        abort_unless($task->company_id === $request->user()->company_id, 404);

        $user = $request->user();
        $isOwner = $user->isOwner();

        if (! $isOwner) {
            abort_unless(
                $task->assigned_to === $user->id || ($task->restaurant_id && $user->canAccessRestaurant($task->restaurant_id)),
                403,
                'Задача поставлена другому ресторану.'
            );
        }

        $rules = [
            'status' => ['nullable', 'in:OPEN,IN_PROGRESS,DONE,CANCELLED'],
            'result_note' => ['nullable', 'string', 'max:1000'],
        ];
        if ($isOwner) {
            $rules += [
                'title' => ['nullable', 'string', 'max:200'],
                'description' => ['nullable', 'string', 'max:2000'],
                'priority' => ['nullable', 'in:LOW,NORMAL,HIGH'],
                'due_date' => ['nullable', 'date'],
                'assigned_to' => ['nullable', 'integer', 'exists:users,id'],
                'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
            ];
        }

        $data = array_filter($request->validate($rules), fn ($v) => $v !== null);
        $before = $task->only(array_keys($data));

        if (($data['status'] ?? null) === 'DONE' && $task->status !== 'DONE') {
            $data['completed_at'] = now();
        }
        if (isset($data['status']) && $data['status'] !== 'DONE') {
            $data['completed_at'] = null;
        }

        $task->update($data);
        AuditLog::write('admin_task_updated', AdminTask::class, $task->id, $before, $data);

        // Владельцу видно, что администратор закрыл задачу.
        if (($data['status'] ?? null) === 'DONE') {
            AppNotification::create([
                'company_id' => $task->company_id,
                'type' => 'admin_task_done',
                'title' => 'Задача выполнена: '.$task->title,
                'message' => trim(($task->restaurant?->name ? $task->restaurant->name.'. ' : '').($task->result_note ?? '')) ?: 'Администратор отметил задачу выполненной.',
                'entity_type' => AdminTask::class,
                'entity_id' => $task->id,
            ]);
        }

        return response()->json(['data' => $task->fresh()->load(['restaurant:id,name', 'assignee:id,name', 'author:id,name'])]);
    }

    public function destroy(Request $request, AdminTask $task): JsonResponse
    {
        Gate::authorize('manage-users');
        abort_unless($task->company_id === $request->user()->company_id, 404);

        AuditLog::write('admin_task_deleted', AdminTask::class, $task->id, $task->toArray(), null);
        $task->delete();

        return response()->json(['data' => ['deleted' => true]]);
    }

    private function notifyAssignee(AdminTask $task, string $title): void
    {
        AppNotification::create([
            'company_id' => $task->company_id,
            'type' => 'admin_task',
            'title' => $title,
            'message' => trim(
                ($task->restaurant?->name ? $task->restaurant->name.'. ' : '')
                .($task->due_date ? 'Срок: '.$task->due_date->format('d.m.Y').'. ' : '')
                .($task->description ?? '')
            ),
            'entity_type' => AdminTask::class,
            'entity_id' => $task->id,
        ]);
    }

    /** Кому можно поручить: администраторы сети (для селектора в форме). */
    public function assignees(Request $request): JsonResponse
    {
        Gate::authorize('view-events');

        $users = User::with('restaurants:id,name')
            ->where('company_id', $request->user()->company_id)
            ->where('is_active', true)
            ->orderBy('name')
            ->get(['id', 'name', 'role'])
            ->map(fn (User $u) => [
                'id' => $u->id,
                'name' => $u->name,
                'role' => $u->role,
                'restaurants' => $u->restaurants->pluck('name')->all(),
                'restaurant_ids' => $u->restaurants->pluck('id')->all(),
            ]);

        return response()->json(['data' => $users]);
    }
}
