<?php

namespace Tests\Feature;

use App\Models\CartItem;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CartItemOwnershipTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_user_cannot_change_another_users_cart_item(): void
    {
        $item = CartItem::create(['user_id' => 1, 'product_id' => 17, 'quantity' => 2]);

        $this->putJson("/carts/items/{$item->id}", ['quantity' => 5], [
            'X-User-Id' => '2',
            'X-User-Role' => 'customer',
        ])->assertForbidden();

        $this->assertSame(2, (int) $item->fresh()->quantity);
    }

    public function test_a_user_cannot_remove_another_users_cart_item(): void
    {
        $item = CartItem::create(['user_id' => 1, 'product_id' => 17, 'quantity' => 2]);

        $this->deleteJson("/carts/items/{$item->id}", [], [
            'X-User-Id' => '2',
            'X-User-Role' => 'customer',
        ])->assertForbidden();

        $this->assertDatabaseHas('cart_items', ['id' => $item->id]);
    }

    public function test_an_admin_can_update_another_users_cart_item(): void
    {
        $item = CartItem::create(['user_id' => 1, 'product_id' => 17, 'quantity' => 2]);

        $this->putJson("/carts/items/{$item->id}", ['quantity' => 5], [
            'X-User-Id' => '3',
            'X-User-Role' => 'admin',
        ])->assertOk();

        $this->assertSame(5, (int) $item->fresh()->quantity);
    }
}
