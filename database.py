import sqlite3
from werkzeug.security import generate_password_hash, check_password_hash

def init_db():
    conn = sqlite3.connect('sentiment_analysis.db')
    cursor = conn.cursor()
    
    # Tạo bảng users
    cursor.execute('''CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    ''')
    # Lịch sử người dùng
    cursor.execute('''CREATE TABLE IF NOT EXISTS user_activities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        activity_type TEXT NOT NULL,
        details TEXT,
        platform TEXT,
        target_id TEXT,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users (id)
    )
    ''')
    
    # Tạo bảng dictionary_updates (lịch sử cập nhật từ điển)
    cursor.execute('''CREATE TABLE IF NOT EXISTS dictionary_updates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        action TEXT NOT NULL,
        word TEXT NOT NULL,
        sentiment TEXT NOT NULL,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users (id)
    )
    ''')
    
    # Tạo user admin mặc định nếu chưa tồn tại
    admin_username = 'admin'
    cursor.execute('SELECT * FROM users WHERE username = ?', (admin_username,))
    if not cursor.fetchone():
        admin_password = generate_password_hash('admin123')
        cursor.execute('''INSERT INTO users (username, password, email, role)
        VALUES (?, ?, ?, ?)
        ''', (admin_username, admin_password, 'admin@example.com', 'admin'))
    
    conn.commit()
    conn.close()

def get_db_connection():
    conn = sqlite3.connect('sentiment_analysis.db')
    conn.row_factory = sqlite3.Row
    return conn