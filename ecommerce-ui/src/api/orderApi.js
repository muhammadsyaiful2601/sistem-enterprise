// src/api/orderApi.js
// Client untuk order-service. Alamat dibaca dari file .env.
import { request } from './http'

const BASE_URL = import.meta.env.VITE_ORDER_URL

export const getOrders = (userId, status) => {
  const query = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : ''
  return request(BASE_URL, `/api/orders/user/${userId}${query}`).then((res) => res.data)
}

export const createOrder = (userId) =>
  request(BASE_URL, '/api/orders', {
    method: 'POST',
    body: { user_id: userId },
  }).then((res) => res.data)

export const payOrder = (orderId) =>
  request(BASE_URL, `/api/orders/${orderId}/pay`, { method: 'PATCH' }).then((res) => res.data)
