<?php

namespace App\Http\Controllers;

use App\Exceptions\CartItemNotFoundException;
use App\Exceptions\ProductNotFoundException;
use App\Http\Requests\AddCartItemRequest;
use App\Http\Requests\UpdateCartItemRequest;
use App\Services\CartService;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Throwable;

class CartController extends Controller
{
    // CartService disuntikkan otomatis oleh Laravel (dependency injection).
    public function __construct(private CartService $cartService)
    {
    }

    // GET /health
    public function health()
    {
        return response()->json([
            'status' => 'ok',
            'service' => 'cart-service'
        ], 200);
    }

    // GET /carts/{userId}
    public function show(int $userId): JsonResponse
    {
        try {
            return response()->json([
                'message' => 'Berhasil mengambil keranjang',
                'data' => $this->cartService->getCart($userId),
            ]);
        } catch (Throwable $e) {
            return $this->errorResponse($e, 'mengambil keranjang');
        }
    }

    // POST /carts (validasi sudah dijalankan oleh AddCartItemRequest)
    public function store(AddCartItemRequest $request): JsonResponse
    {
        try {
            $data = $request->validated();
            $item = $this->cartService->addItem($data['user_id'], $data['product_id'], $data['quantity'] ?? 1);

            // 201 kalau item baru dibuat, 200 kalau hanya menambah jumlah item yang sudah ada.
            return response()->json([
                'message' => 'Item berhasil ditambahkan ke keranjang',
                'data' => $item,
            ], $item->wasRecentlyCreated ? 201 : 200);
        } catch (ProductNotFoundException $e) {
            return response()->json(['message' => $e->getMessage()], 404);
        } catch (Throwable $e) {
            return $this->errorResponse($e, 'menambahkan item');
        }
    }

    // PUT /carts/items/{id}
    public function update(UpdateCartItemRequest $request, int $id): JsonResponse
    {
        try {
            $item = $this->cartService->updateQuantity(
                $id,
                $request->validated()['quantity'],
                (int) $request->header('X-User-Id'),
                $request->header('X-User-Role') === 'admin',
            );

            return response()->json(['message' => 'Jumlah item berhasil diperbarui', 'data' => $item]);
        } catch (CartItemNotFoundException $e) {
            // Error yang sudah diduga: balas 404, tidak perlu dicatat sebagai error.
            return response()->json(['message' => $e->getMessage()], 404);
        } catch (AuthorizationException $e) {
            return response()->json(['message' => $e->getMessage()], 403);
        } catch (Throwable $e) {
            return $this->errorResponse($e, 'memperbarui item');
        }
    }

    // DELETE /carts/items/{id}
    public function destroy(Request $request, int $id): JsonResponse
    {
        try {
            $this->cartService->removeItem(
                $id,
                (int) $request->header('X-User-Id'),
                $request->header('X-User-Role') === 'admin',
            );

            return response()->json(['message' => 'Item berhasil dihapus dari keranjang']);
        } catch (CartItemNotFoundException $e) {
            return response()->json(['message' => $e->getMessage()], 404);
        } catch (AuthorizationException $e) {
            return response()->json(['message' => $e->getMessage()], 403);
        } catch (Throwable $e) {
            return $this->errorResponse($e, 'menghapus item');
        }
    }

    // DELETE /carts/{userId}
    public function clear(int $userId): JsonResponse
    {
        try {
            return response()->json([
                'message' => 'Keranjang berhasil dikosongkan',
                'data' => ['deleted_items' => $this->cartService->clearCart($userId)],
            ]);
        } catch (Throwable $e) {
            return $this->errorResponse($e, 'mengosongkan keranjang');
        }
    }

    // Satu tempat untuk error tak terduga, dipanggil dari blok catch di atas.
    private function errorResponse(Throwable $e, string $action): JsonResponse
    {
        // Catat lengkap dengan lokasinya. Ini bahan utama untuk debugging.
        Log::error("Gagal {$action}", [
            'error' => $e->getMessage(),
            'file' => $e->getFile(),
            'line' => $e->getLine(),
        ]);

        $body = ['message' => "Gagal {$action}"];

        // Detail error hanya dikirim ke client saat APP_DEBUG=true.
        if (config('app.debug')) {
            $body['error'] = $e->getMessage();
            $body['location'] = $e->getFile().':'.$e->getLine();
        }

        return response()->json($body, 500);
    }
}