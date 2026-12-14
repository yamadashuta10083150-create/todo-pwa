<?php

use App\Http\Controllers\DeviceController;
use App\Http\Controllers\EventController;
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

    Route::get('/events', [EventController::class, 'index']);
    Route::post('/events/join', [EventController::class, 'join']);
    Route::get('/events/invite/{code}', [EventController::class, 'invite']);
    Route::put('/events/{id}', [EventController::class, 'upsert']);
    Route::delete('/events/{id}', [EventController::class, 'destroy']);
    Route::post('/events/{id}/members', [EventController::class, 'addGuest']);
    Route::delete('/events/{id}/members/{memberId}', [EventController::class, 'removeMember']);
    Route::put('/events/{id}/expenses/{expenseId}', [EventController::class, 'saveExpense']);
    Route::delete('/events/{id}/expenses/{expenseId}', [EventController::class, 'deleteExpense']);
    Route::put('/events/{id}/payments/{pid}', [EventController::class, 'savePayment']);
    Route::delete('/events/{id}/payments/{pid}', [EventController::class, 'deletePayment']);
    Route::put('/events/{id}/settlement-date', [EventController::class, 'saveSettleDate']);
    Route::post('/events/{id}/remind', [EventController::class, 'remind']);
    Route::put('/events/{id}/recurring/{rid}', [EventController::class, 'saveRecurring']);
    Route::delete('/events/{id}/recurring/{rid}', [EventController::class, 'deleteRecurring']);

    Route::put('/devices', [DeviceController::class, 'store']);
    Route::delete('/devices', [DeviceController::class, 'destroy']);
});
