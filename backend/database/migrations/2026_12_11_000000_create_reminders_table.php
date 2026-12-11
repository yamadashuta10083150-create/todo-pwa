<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('reminders', function (Blueprint $table) {
            $table->string('id', 64)->primary();           // フロントのTODO id
            $table->text('endpoint');                       // 購読エンドポイント(所有者の識別)
            $table->string('endpoint_hash', 64)->index();   // 検索用 sha256
            $table->json('subscription');                   // Web Push 購読情報
            $table->string('title', 200);
            $table->timestamp('remind_at')->index();
            $table->timestamp('sent_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reminders');
    }
};
