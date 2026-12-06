<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Exceptions\NotFoundException;
use App\Models\Order;
use Illuminate\Auth\Access\AuthorizationException;

class OrderQueryService
{
    // Memeriksa kesehatan layanan
    public function healthCheck()
    {
        return [
            "status" => "ok",
            "service" => "order-service"
        ];
    }

    // Mengambil detail pesanan berdasarkan ID
    public function getOrderById($id, int $userId, bool $isAdmin = false)
    {
        $order = Order::with('orderItems')->find($id);

        if (!$order) {
            throw new NotFoundException("Pesanan dengan id {$id} tidak ditemukan");
        }

        $this->ensureOwner($order, $userId, $isAdmin);

        return $order;
    }

    // Mengambil seluruh pesanan dengan filter status opsional
    public function getAllOrders($status = null)
    {
        $query = Order::with('orderItems')->orderBy('created_at', 'desc');

        if ($status) {
            $query->where('status', $status);
        }

        return $query->get();
    }

    // Mengambil daftar pesanan satu user dengan filter status opsional
    public function getOrdersByUser($userId, $status = null)
    {
        $query = Order::with('orderItems')
            ->where('user_id', $userId)
            ->orderBy('created_at', 'desc');

        if ($status) {
            $query->where('status', $status);
        }

        return $query->get();
    }

    // Simulasi pembayaran pesanan
    public function payOrder($id, int $userId, bool $isAdmin = false)
    {
        $order = Order::with('orderItems')->find($id);

        if (!$order) {
            throw new NotFoundException("Pesanan dengan id {$id} tidak ditemukan");
        }

        $this->ensureOwner($order, $userId, $isAdmin);

        if ($order->status !== 'PENDING') {
            throw new BusinessRuleException("Pesanan berstatus {$order->status}, hanya pesanan PENDING yang dapat dibayar");
        }

        // Ubah status menjadi PAID
        $order->update(['status' => 'PAID']);

        return $order->fresh('orderItems');
    }

    private function ensureOwner(Order $order, int $userId, bool $isAdmin): void
    {
        if (!$isAdmin && (int) $order->user_id !== $userId) {
            throw new AuthorizationException('Kamu tidak boleh mengakses pesanan milik user lain');
        }
    }
}