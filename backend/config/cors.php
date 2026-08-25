<?php

$configuredOrigins = array_filter(array_map(
    'trim',
    explode(',', env('FRONTEND_URLS', env('FRONTEND_URL', '')))
));

return [
    'paths' => ['api/*', 'sanctum/csrf-cookie', 'storage/*'],
    'allowed_methods' => ['*'],
    // Dev-сервер Vite открывают и по localhost, и по 127.0.0.1 — обе формы
    // должны работать без правки конфига. В проде задается FRONTEND_URLS.
    'allowed_origins' => array_values(array_unique(array_filter([
        ...$configuredOrigins,
        ...(env('APP_ENV') === 'production' ? [] : [
            'http://localhost:5173',
            'http://127.0.0.1:5173',
            'http://localhost:5174',
            'http://127.0.0.1:5174',
        ]),
    ]))),
    'allowed_origins_patterns' => [],
    'allowed_headers' => ['*'],
    // The SPA reads the export filename off this header; without exposing it,
    // the browser hides it from JS on cross-origin responses.
    'exposed_headers' => ['Content-Disposition'],
    'max_age' => 0,
    'supports_credentials' => false,
];
