// Semua akun demo memakai password: rahasia123.
export const users = [
  {
    id: 1,
    username: 'budi',
    name: 'Budi Santoso',
    role: 'customer',
    passwordHash: '$2b$10$CKmQruDhUCSp1PdHevNPK..Cc55LtbVKINvPQ2uXivH2rkYCZ2y1W',
  },
  {
    id: 2,
    username: 'siti',
    name: 'Siti Rahma',
    role: 'customer',
    passwordHash: '$2b$10$PeCJMr1Q5/dZJM0cfzvMQ.g84R4LQdPwTmj0J7Z9xI8zsIJ/b5n6W',
  },
  {
    id: 3,
    username: 'admin',
    name: 'Admin',
    role: 'admin',
    passwordHash: '$2b$10$NqLkW7ZKjBpEkgdpk3RBR.NP74EoTErx5sb1uqvMFmwiA0kCX.r3u',
  },
]

export function findUser(username) {
    return users.find((user) => user.username === username)
}