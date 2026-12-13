<?php

use App\Http\Controllers\DeviceController;
use App\Http\Controllers\PublicController;
use App\Http\Controllers\TodoController;
use Illuminate\Support\Facades\Route;

Route::get('/vapid-key', [PublicController::class, 'vapidKey']);
Route::post('/cron/dispatch', [PublicController::class, 'dispatch']);

Route::middleware('firebase')->group(function () {
    Route::get('/me', [PublicController::class, 'me']);

    Route::get('/todos', [TodoController::class, 'index']);
    Route::post('/todos/import', [TodoController::class, 'import']);
    Route::put('/todos/{id}', [TodoController::class, 'upsert']);
    Route::delete('/todos/{id}', [TodoController::class, 'destroy']);

    Route::put('/devices', [DeviceController::class, 'store']);
    Route::delete('/devices', [DeviceController::class, 'destroy']);
});
