<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// In-app напоминания по банкетам (§5.13): каждое утро.
Schedule::command('banquet:reminders')->dailyAt('08:00');
