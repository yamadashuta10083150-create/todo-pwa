<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('events', function (Blueprint $t) {
            $t->string('id', 64)->primary();
            $t->string('name', 100);
            $t->string('invite_code', 32)->unique();
            $t->foreignId('created_by')->constrained('users')->cascadeOnDelete();
            $t->timestamps();
        });

        // 参加者。user_id が null の人は「アプリを使わない人(名前だけ)」
        Schema::create('event_members', function (Blueprint $t) {
            $t->id();
            $t->string('event_id', 64);
            $t->foreign('event_id')->references('id')->on('events')->cascadeOnDelete();
            $t->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $t->string('name', 50);
            $t->timestamps();
            $t->unique(['event_id', 'user_id']);
        });

        Schema::create('expenses', function (Blueprint $t) {
            $t->string('id', 64)->primary();
            $t->string('event_id', 64);
            $t->foreign('event_id')->references('id')->on('events')->cascadeOnDelete();
            $t->foreignId('payer_id')->constrained('event_members')->restrictOnDelete();
            $t->string('title', 100);
            $t->unsignedInteger('amount'); // 円
            $t->date('paid_on');
            $t->timestamps();
        });

        // この支出を均等に負担する人
        Schema::create('expense_participants', function (Blueprint $t) {
            $t->string('expense_id', 64);
            $t->foreign('expense_id')->references('id')->on('expenses')->cascadeOnDelete();
            $t->foreignId('member_id')->constrained('event_members')->cascadeOnDelete();
            $t->primary(['expense_id', 'member_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('expense_participants');
        Schema::dropIfExists('expenses');
        Schema::dropIfExists('event_members');
        Schema::dropIfExists('events');
    }
};
