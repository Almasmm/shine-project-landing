<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Media;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class MediaController extends Controller
{
    /**
     * Generic image upload for restaurant covers, galleries, spaces and menu items.
     * Returns a public URL that can be stored on the target model.
     */
    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-restaurants');

        $data = $request->validate([
            'file' => ['required', 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'max:8192'],
            'collection' => ['nullable', 'in:cover,gallery,space,menu,attachment'],
        ]);

        $path = $request->file('file')->store('uploads/'.($data['collection'] ?? 'default'), 'public');

        $media = Media::create([
            'company_id' => $request->user()->company_id,
            'model_type' => 'pending',
            'model_id' => 0,
            'collection' => $data['collection'] ?? 'default',
            'path' => $path,
            'original_name' => $request->file('file')->getClientOriginalName(),
            'mime' => $request->file('file')->getMimeType(),
            'size' => $request->file('file')->getSize(),
        ]);

        return response()->json(['data' => [
            'id' => $media->id,
            'url' => asset('storage/'.$path),
            'path' => $path,
        ]], 201);
    }
}
