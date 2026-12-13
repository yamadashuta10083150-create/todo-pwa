<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 旧スキーマ(端末単位のreminders / メール+パスワードのusers)を破棄して作り直す
        Schema::dropIfExists('reminders');
        Schema::dropIfExists('password_reset_tokens');
        Schema::dropIfExists('users');

        Schema::create('users', function (Blueprint $table) {
            $table->id();
            $table->string('firebase_uid', 128)->unique();
            $table->string('name')->nullable();
            $table->timestamps();
        });

        Schema::create('todos', function (Blueprint $table) {
            $table->string('id', 64)->primary();            // クライアント生成のUUID
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('text', 200);
            $table->boolean('done')->default(false);
            $table->timestamp('due_at')->nullable();
            $table->json('reminder_offsets');                // 期日の何分前か [30, 60, 1440]
            $table->timestamps();
            $table->index(['user_id', 'created_at']);
        });

        Schema::create('devices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('endpoint_hash', 64)->unique();
            $table->text('endpoint');
            $table->json('subscription');
            $table->timestamps();
        });

        Schema::create('reminders', function (Blueprint $table) {
            $table->id();
            $table->string('todo_id', 64);
            $table->foreign('todo_id')->references('id')->on('todos')->cascadeOnDelete();
            $table->unsignedInteger('minutes');
            $table->timestamp('remind_at')->index();
            $table->timestamp('sent_at')->nullable();
            $table->unique(['todo_id', 'minutes']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reminders');
        Schema::dropIfExists('devices');
        Schema::dropIfExists('todos');
    }
};
