<?php

use App\Http\Controllers\ReminderController;
use Illuminate\Support\Facades\Route;

Route::get('/vapid-key', [ReminderController::class, 'vapidKey']);
Route::put('/reminders/{id}', [ReminderController::class, 'upsert']);
Route::delete('/reminders/{id}', [ReminderController::class, 'destroy']);
Route::post('/cron/dispatch', [ReminderController::class, 'dispatch']);
