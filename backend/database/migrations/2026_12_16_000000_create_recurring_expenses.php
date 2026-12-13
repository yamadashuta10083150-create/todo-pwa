<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 毎月 day 日に自動で追加される支出のひな形。next_on = 次に追加する日
        Schema::create('recurring_expenses', function (Blueprint $t) {
            $t->string('id', 64)->primary();
            $t->string('event_id', 64);
            $t->foreign('event_id')->references('id')->on('events')->cascadeOnDelete();
            $t->foreignId('payer_id')->constrained('event_members')->restrictOnDelete();
            $t->string('title', 100);
            $t->unsignedInteger('amount');
            $t->unsignedTinyInteger('day');
            $t->date('next_on');
            $t->timestamps();
        });

        Schema::create('recurring_expense_participants', function (Blueprint $t) {
            $t->string('recurring_expense_id', 64);
            $t->foreign('recurring_expense_id')->references('id')->on('recurring_expenses')->cascadeOnDelete();
            $t->foreignId('member_id')->constrained('event_members')->cascadeOnDelete();
            $t->primary(['recurring_expense_id', 'member_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('recurring_expense_participants');
        Schema::dropIfExists('recurring_expenses');
    }
};
