<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('events', function (Blueprint $t) {
            $t->date('settle_on')->nullable();           // 次の精算日
            $t->unsignedTinyInteger('settle_day')->nullable(); // 毎月の場合の日(1回だけなら null)
            $t->date('settle_notified_on')->nullable();  // 通知済みの精算日
            $t->timestamp('last_reminded_at')->nullable(); // 手動の催促(連打防止)
        });

        // 支払い済みの記録: from が to に amount 円を渡した
        Schema::create('payments', function (Blueprint $t) {
            $t->string('id', 64)->primary();
            $t->string('event_id', 64);
            $t->foreign('event_id')->references('id')->on('events')->cascadeOnDelete();
            $t->foreignId('from_id')->constrained('event_members')->restrictOnDelete();
            $t->foreignId('to_id')->constrained('event_members')->restrictOnDelete();
            $t->unsignedInteger('amount');
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payments');
        Schema::table('events', function (Blueprint $t) {
            $t->dropColumn(['settle_on', 'settle_day', 'settle_notified_on', 'last_reminded_at']);
        });
    }
};
