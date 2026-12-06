<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreOrderRequest;
use App\Http\Requests\UserOrdersRequest;
use App\Services\OrderService;
use App\Services\OrderQueryService;
use Illuminate\Http\Request;

class OrderController extends Controller
{
    protected $orderService;
    protected $queryService;

    public function __construct(OrderService $orderService, OrderQueryService $queryService)
    {
        $this->orderService = $orderService;
        $this->queryService = $queryService;
    }

    public function health()
    {
        return response()->json($this->queryService->healthCheck(), 200);
    }

    public function index(Request $request)
    {
        $status = $request->query('status');
        $orders = $this->queryService->getAllOrders($status);

        return response()->json([
            'message' => 'Berhasil mengambil daftar pesanan',
            'data' => $orders
        ], 200);
    }

    public function store(StoreOrderRequest $request)
    {
        $order = $this->orderService->checkout($request->user_id);

        return response()->json([
            'message' => 'Pesanan berhasil dibuat',
            'data' => $order
        ], 201);
    }

    public function show(Request $request, $id)
    {
        if (!is_numeric($id)) {
            return response()->json(['message' => "Pesanan dengan id {$id} tidak ditemukan"], 404);
        }

        $order = $this->queryService->getOrderById(
            $id,
            (int) $request->header('X-User-Id'),
            $request->header('X-User-Role') === 'admin',
        );

        return response()->json([
            'message' => 'Berhasil mengambil pesanan',
            'data' => $order
        ], 200);
    }

    public function userOrders(UserOrdersRequest $request, $userId)
    {
        if (!is_numeric($userId)) {
            return response()->json(['message' => "User dengan id {$userId} tidak ditemukan"], 404);
        }

        $status = $request->query('status');
        $orders = $this->queryService->getOrdersByUser($userId, $status);

        return response()->json([
            'message' => 'Berhasil mengambil daftar pesanan',
            'data' => $orders
        ], 200);
    }

    public function pay(Request $request, $id)
    {
        if (!is_numeric($id)) {
            return response()->json(['message' => "Pesanan dengan id {$id} tidak ditemukan"], 404);
        }

        $order = $this->queryService->payOrder(
            $id,
            (int) $request->header('X-User-Id'),
            $request->header('X-User-Role') === 'admin',
        );

        return response()->json([
            'message' => 'Pesanan berhasil dibayar',
            'data' => $order
        ], 200);
    }
}