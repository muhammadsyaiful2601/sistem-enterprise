<?php

namespace Tests\Feature;

use App\Models\Order;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class OrderOwnershipTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_user_cannot_view_another_users_order(): void
    {
        $order = Order::create(['user_id' => 1, 'status' => 'PENDING', 'total_amount' => 100]);

        $this->getJson("/api/orders/{$order->id}", [
            'X-User-Id' => '2',
            'X-User-Role' => 'customer',
        ])->assertForbidden();
    }

    public function test_a_user_cannot_pay_another_users_order(): void
    {
        $order = Order::create(['user_id' => 1, 'status' => 'PENDING', 'total_amount' => 100]);

        $this->patchJson("/api/orders/{$order->id}/pay", [], [
            'X-User-Id' => '2',
            'X-User-Role' => 'customer',
        ])->assertForbidden();

        $this->assertSame('PENDING', $order->fresh()->status);
    }

    public function test_an_admin_can_view_another_users_order(): void
    {
        $order = Order::create(['user_id' => 1, 'status' => 'PENDING', 'total_amount' => 100]);

        $this->getJson("/api/orders/{$order->id}", [
            'X-User-Id' => '3',
            'X-User-Role' => 'admin',
        ])->assertOk()->assertJsonPath('data.id', $order->id);
    }
}
