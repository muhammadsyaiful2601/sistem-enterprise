<?php

namespace App\Services;

use App\Exceptions\CartItemNotFoundException;
use App\Exceptions\ProductNotFoundException;
use App\Models\CartItem;
use Illuminate\Auth\Access\AuthorizationException;

class CartService
{
    public function __construct(private ProductService $productService)
    {
    }

    // Isi keranjang satu user beserta total jumlah barangnya.
    public function getCart(int $userId): array
    {
        $items = CartItem::forUser($userId)->get();

        return [
            'user_id' => $userId,
            'items' => $items,
            'total_quantity' => $items->sum('quantity'),
        ];
    }

    // Tambah item. Kalau produk yang sama sudah ada, jumlahnya ditambah.
    public function addItem(int $userId, int $productId, int $quantity): CartItem
    {
        if (! $this->productService->getProduct($productId)) {
            throw new ProductNotFoundException($productId);
        }

        $item = CartItem::firstOrNew(['user_id' => $userId, 'product_id' => $productId]);
        $item->quantity = ($item->exists ? $item->quantity : 0) + $quantity;
        $item->save();

        return $item;
    }

    // Ubah jumlah item. Melempar exception kalau id tidak ditemukan.
    public function updateQuantity(int $id, int $quantity, int $userId, bool $isAdmin = false): CartItem
    {
        $item = $this->findItemForUser($id, $userId, $isAdmin);

        $item->update(['quantity' => $quantity]);

        return $item;
    }

    // Hapus satu item. Melempar exception kalau id tidak ditemukan.
    public function removeItem(int $id, int $userId, bool $isAdmin = false): void
    {
        $this->findItemForUser($id, $userId, $isAdmin)->delete();
    }

    // Kosongkan keranjang satu user. Mengembalikan jumlah item yang terhapus.
    public function clearCart(int $userId): int
    {
        return CartItem::where('user_id', $userId)->delete();
    }

    private function findItemForUser(int $id, int $userId, bool $isAdmin): CartItem
    {
        $item = CartItem::find($id);

        if (! $item) {
            throw new CartItemNotFoundException($id);
        }

        if (! $isAdmin && (int) $item->user_id !== $userId) {
            throw new AuthorizationException('Kamu tidak boleh mengakses item keranjang milik user lain');
        }

        return $item;
    }
}