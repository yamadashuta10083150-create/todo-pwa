<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // スヌーズ(再通知予約)。1タスクにつき最大1件
        Schema::create('snoozes', function (Blueprint $table) {
            $table->id();
            $table->string('todo_id', 64)->unique();
            $table->foreign('todo_id')->references('id')->on('todos')->cascadeOnDelete();
            $table->timestamp('remind_at')->index();
            $table->timestamp('sent_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('snoozes');
    }
};
