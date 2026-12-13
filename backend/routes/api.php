<?php

use App\Http\Controllers\DeviceController;
use App\Http\Controllers\NotifyActionController;
use App\Http\Controllers\PublicController;
use App\Http\Controllers\TodoController;
use Illuminate\Support\Facades\Route;

Route::get('/vapid-key', [PublicController::class, 'vapidKey']);
Route::post('/cron/dispatch', [PublicController::class, 'dispatch']);
Route::post('/notify-action', NotifyActionController::class)->middleware('throttle:60,1');

Route::middleware('firebase')->group(function () {
    Route::get('/me', [PublicController::class, 'me']);

    Route::get('/todos', [TodoController::class, 'index']);
    Route::post('/todos/import', [TodoController::class, 'import']);
    Route::put('/todos/{id}', [TodoController::class, 'upsert']);
    Route::post('/todos/{id}/action', [TodoController::class, 'action']);
    Route::delete('/todos/{id}', [TodoController::class, 'destroy']);

    Route::put('/devices', [DeviceController::class, 'store']);
    Route::delete('/devices', [DeviceController::class, 'destroy']);
});
