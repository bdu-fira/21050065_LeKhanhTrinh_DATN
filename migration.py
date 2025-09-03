# migration.py
from database import init_db

if __name__ == '__main__':
    print("Đang cập nhật database...")
    init_db()
    print("Cập nhật database thành công!")