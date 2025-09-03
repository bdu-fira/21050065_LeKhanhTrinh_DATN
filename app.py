from googleapiclient.discovery import build
import re
import webbrowser
import csv
import os
from flask import Flask, render_template, request, jsonify, redirect, url_for, session, flash
from werkzeug.security import generate_password_hash, check_password_hash
import sqlite3
from functools import wraps
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.chrome.options import Options
import time
from bs4 import BeautifulSoup
from webdriver_manager.chrome import ChromeDriverManager
from database import init_db, get_db_connection

app = Flask(__name__)
app.secret_key = os.urandom(24)  # Secret key cho session
# YouTube API Key
API_KEY = "AIzaSyCMpI9Ri8m4xDoRNJMf5gdvebkIYDbceNs"
youtube = build('youtube', 'v3', developerKey=API_KEY)

# Decorator để kiểm tra đăng nhập
def login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'user_id' not in session:
            flash('Vui lòng đăng nhập để truy cập trang này', 'danger')
            return redirect(url_for('login', next=request.url))
        return f(*args, **kwargs)
    return decorated_function

# Decorator để kiểm tra quyền admin
def admin_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'user_id' not in session:
            flash('Vui lòng đăng nhập để truy cập trang này', 'danger')
            return redirect(url_for('login'))
        
        conn = get_db_connection()
        user = conn.execute('SELECT * FROM users WHERE id = ?', (session['user_id'],)).fetchone()
        conn.close()
        
        if user['role'] != 'admin':
            flash('Bạn không có quyền truy cập trang này', 'danger')
            return redirect(url_for('home'))
        
        return f(*args, **kwargs)
    return decorated_function

# Route đăng nhập
@app.route('/login', methods=['GET', 'POST'])
def login():
    if request.method == 'POST':
        username = request.form['username']
        password = request.form['password']
        
        conn = get_db_connection()
        user = conn.execute('SELECT * FROM users WHERE username = ?', (username,)).fetchone()
        conn.close()
        
        if user and check_password_hash(user['password'], password):
            session['user_id'] = user['id']
            session['username'] = user['username']
            session['role'] = user['role']
            flash(f'Xin chào {user["username"]}! Bạn đã đăng nhập thành công.', 'success')
            
            next_page = request.args.get('next')
            return redirect(next_page or url_for('home'))
        else:
            flash('Tên đăng nhập hoặc mật khẩu không chính xác. Vui lòng thử lại.', 'danger')
    
    return render_template('login.html')


# Route đăng ký
@app.route('/register', methods=['GET', 'POST'])
def register():
    if request.method == 'POST':
        username = request.form['username']
        password = request.form['password']
        email = request.form['email']
        
        conn = get_db_connection()
        try:
            # Kiểm tra username và email đã tồn tại chưa
            existing_user = conn.execute('SELECT * FROM users WHERE username = ? OR email = ?', 
                                       (username, email)).fetchone()
            if existing_user:
                if existing_user['username'] == username:
                    flash('Tên đăng nhập đã được sử dụng. Vui lòng chọn tên khác.', 'danger')
                else:
                    flash('Email đã được đăng ký. Vui lòng sử dụng email khác.', 'danger')
                return redirect(url_for('register'))
                
            hashed_password = generate_password_hash(password)
            conn.execute('''INSERT INTO users (username, password, email, role) 
                         VALUES (?, ?, ?, 'user')''', 
                         (username, hashed_password, email))
            conn.commit()
            flash('Đăng ký tài khoản thành công! Vui lòng đăng nhập để bắt đầu sử dụng.', 'success')
            return redirect(url_for('login'))
        except Exception as e:
            flash('Có lỗi xảy ra khi đăng ký tài khoản. Vui lòng thử lại sau.', 'danger')
        finally:
            conn.close()
    
    return render_template('register.html')

# Route đăng xuất
@app.route('/logout')
def logout():
    username = session.get('username', 'Người dùng')
    session.clear()
    flash(f'{username} đã đăng xuất thành công. Hẹn gặp lại!', 'info')
    return redirect(url_for('home'))

# Trang quản lý người dùng (chỉ admin)
@app.route('/admin/users')
@login_required
@admin_required
def admin_users():
    conn = get_db_connection()
    users = conn.execute('SELECT * FROM users ORDER BY created_at DESC').fetchall()
    conn.close()
    return render_template('admin_users.html', users=users)

# Route xóa người dùng (chỉ admin)
# Route xóa người dùng (admin)
@app.route('/admin/delete-user/<int:user_id>', methods=['POST'])
@admin_required
def delete_user(user_id):
    if user_id == session['user_id']:
        flash('Bạn không thể xóa chính tài khoản của mình.', 'warning')
        return redirect(url_for('admin_users'))
    
    conn = get_db_connection()
    user = conn.execute('SELECT username FROM users WHERE id = ?', (user_id,)).fetchone()
    
    if not user:
        flash('Người dùng không tồn tại.', 'danger')
        conn.close()
        return redirect(url_for('admin_users'))
    
    try:
        conn.execute('DELETE FROM users WHERE id = ?', (user_id,))
        conn.commit()
        flash(f'Đã xóa tài khoản {user["username"]} thành công.', 'success')
    except Exception as e:
        flash(f'Lỗi khi xóa người dùng: {str(e)}', 'danger')
    finally:
        conn.close()
    
    return redirect(url_for('admin_users'))


# Tải từ điển cảm xúc
def load_sentiment_dict(filepath):
    sentiment_dict = {
        'Tích cực': set(),
        'Tiêu cực': set()
    }
    try:
        with open(filepath, mode='r', encoding='utf-8-sig') as csvfile:
            reader = csv.DictReader(csvfile)
            for row in reader:
                word = row['Từ khóa'].strip().lower()
                sentiment = row['Cảm xúc'].strip()
                if sentiment in ['Tích cực', 'Tiêu cực']:
                    sentiment_dict[sentiment].add(word)
        print(f"Đã tải {len(sentiment_dict['Tích cực'])} từ tích cực và {len(sentiment_dict['Tiêu cực'])} từ tiêu cực")
        return sentiment_dict
    except Exception as e:
        print(f"Lỗi khi tải từ điển: {str(e)}")
        return None

# Tải từ điển khi khởi động
SENTIMENT_DICT = load_sentiment_dict('tu-dien.csv')

@app.route('/')
def home():
    return render_template('home.html')

@app.route('/maps')
@login_required
def maps_analysis():
    return render_template('maps.html')

@app.route('/youtube')
@login_required
def youtube_analysis():
    return render_template('index.html')

@app.route('/analyze', methods=['POST'])
def analyze():
    try:
        video_url = request.json.get('video_url', '').strip()
        if not video_url:
            return jsonify({"error": "Vui lòng nhập URL video YouTube!"}), 400

        video_id = extract_video_id(video_url)
        if not video_id:
            return jsonify({"error": "URL video không hợp lệ!"}), 400

        # Lấy thông tin video
        video_info = get_video_info(video_id)
        comments = get_youtube_comments(video_id)
        
        if not comments:
            return jsonify({"error": "Không tìm thấy bình luận nào!"}), 404

        if SENTIMENT_DICT is None:
            return jsonify({"error": "Không thể tải từ điển cảm xúc!"}), 500

        # Phân tích bình luận và từ khóa
        analysis_result = analyze_comments(comments)
        stats = calculate_stats(analysis_result["results"])

        if 'user_id' in session:
            log_user_activity(
                session['user_id'],
                'analyze_youtube',
                f"Phân tích video YouTube: {video_info.get('title', '')}",
                'youtube',
                video_id
            )   
                 
        return jsonify({
            "video_info": video_info,
            "results": analysis_result["results"],
            "stats": stats,
            "keyword_stats": analysis_result["keyword_stats"],
            "total_comments": len(comments)
        })

    except Exception as e:
        return jsonify({"error": f"Lỗi hệ thống: {str(e)}"}), 500
    
    
def get_video_info(video_id):
    try:
        request = youtube.videos().list(
            part="snippet,statistics",
            id=video_id
        )
        response = request.execute()
        
        if not response.get('items'):
            return None
            
        item = response['items'][0]
        snippet = item['snippet']
        stats = item['statistics']
        
        return {
            "title": snippet['title'],
            "channel": snippet['channelTitle'],
            "thumbnail": snippet['thumbnails']['high']['url'],
            "view_count": stats.get('viewCount', 0),
            "like_count": stats.get('likeCount', 0),
            "comment_count": stats.get('commentCount', 0),
            "published_at": snippet['publishedAt']
        }
    except Exception as e:
        print(f"Lỗi khi lấy thông tin video: {str(e)}")
        return None

@app.route('/analyze-maps', methods=['POST'])
def analyze_maps():
    try:
        place_url = request.json.get('place_url', '').strip()
        if not place_url:
            return jsonify({"error": "URL địa điểm không được để trống"}), 400

        # Lấy thông tin địa điểm và reviews
        place_info, reviews = scrape_google_maps_reviews(place_url)
        
        if not reviews:
            return jsonify({"error": "Không tìm thấy đánh giá nào"}), 404

        # Phân tích đánh giá và từ khóa
        analysis_result = analyze_map_reviews(reviews)
        stats = calculate_map_stats(analysis_result["results"])

        if 'user_id' in session:
            log_user_activity(
                session['user_id'],
                'analyze_maps',
                f"Phân tích Google Maps: {place_info.get('name', '')}",
                'maps',
                place_url
            )        
        return jsonify({
            "place_info": place_info,
            "results": analysis_result["results"],
            "stats": stats,
            "keyword_stats": analysis_result["keyword_stats"],
            "total_reviews": len(reviews)
        })

    except Exception as e:
        print(f"Lỗi server khi phân tích Maps: {str(e)}")
        return jsonify({"error": f"Lỗi server: {str(e)}"}), 500
    
    
def extract_video_id(video_url):
    try:
        match = re.search(r"(?:v=|youtu\.be/)([a-zA-Z0-9_-]{11})", video_url)
        return match.group(1) if match else None
    except Exception:
        return None

def get_youtube_comments(video_id):
    comments = []
    try:
        request = youtube.commentThreads().list(
            part="snippet",
            videoId=video_id,
            maxResults=100,
            textFormat="plainText",
            order="time"  # Sắp xếp theo thời gian mới nhất
        )

        while request:
            response = request.execute()
            
            for item in response.get("items", []):
                comment = item["snippet"]["topLevelComment"]["snippet"]["textDisplay"]
                published_at = item["snippet"]["topLevelComment"]["snippet"]["publishedAt"]
                comments.append({
                    "text": comment,
                    "published_at": published_at
                })

            if "nextPageToken" in response:
                request = youtube.commentThreads().list(
                    part="snippet",
                    videoId=video_id,
                    pageToken=response["nextPageToken"],
                    maxResults=100
                )
            else:
                break

        return comments

    except Exception as e:
        print(f"[ERROR] Lỗi YouTube API: {str(e)}")
        return []

def analyze_comments(comments):
    results = []
    
    # Tải từ điển
    sentiment_dict = load_sentiment_dict('tu-dien.csv')
    if sentiment_dict is None:
        return {
            "results": results,
            "keyword_stats": {
                "positive_single_words": [],
                "positive_compound_words": [],
                "negative_single_words": [],
                "negative_compound_words": []
            }
        }
    
    positive_single_words = {}
    positive_compound_words = {}
    negative_single_words = {}
    negative_compound_words = {}
    
    for comment_data in comments:
        try:
            # Xử lý cả trường hợp comment_data là chuỗi
            if isinstance(comment_data, str):
                text = comment_data
                published_at = ""
                author = "Ẩn danh"
            else:
                text = comment_data.get("text", "")
                published_at = comment_data.get("published_at", "")
                author = comment_data.get("author", "Ẩn danh")
            
            text_lower = text.lower()
            positive_count = 0
            negative_count = 0
            
            # Đếm từ ghép trước
            for phrase in list(sentiment_dict['Tích cực']) + list(sentiment_dict['Tiêu cực']):
                if len(phrase.split()) > 1:  # Từ ghép
                    count = text_lower.count(phrase)
                    if count > 0:
                        if phrase in sentiment_dict['Tích cực']:
                            positive_count += count
                            positive_compound_words[phrase] = positive_compound_words.get(phrase, 0) + count
                        else:
                            negative_count += count
                            negative_compound_words[phrase] = negative_compound_words.get(phrase, 0) + count
            
            # Đếm từ đơn
            words = re.findall(r'\b[\wÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝàáâãèéêìíòóôõùúýĂăĐđĨĩŨũƠơƯưẠ-ỹ]+\b', text_lower)
            
            for word in words:
                if word in sentiment_dict['Tích cực'] and len(word.split()) == 1:
                    positive_count += 1
                    positive_single_words[word] = positive_single_words.get(word, 0) + 1
                elif word in sentiment_dict['Tiêu cực'] and len(word.split()) == 1:
                    negative_count += 1
                    negative_single_words[word] = negative_single_words.get(word, 0) + 1
            
            # Logic phân loại cảm xúc (giữ nguyên)
            if positive_count == 0 and negative_count == 0:
                sentiment = "Trung lập"
            elif positive_count >= 3 and negative_count == 0:
                sentiment = "Rất tích cực"
            elif negative_count >= 3 and positive_count == 0:
                sentiment = "Rất tiêu cực"
            elif positive_count > negative_count:
                sentiment = "Tích cực"
            elif negative_count > positive_count:
                sentiment = "Tiêu cực"
            else:
                if positive_count >= 3:
                    results.append({
                        "comment": text,
                        "published_at": published_at,
                        "author": author,
                        "sentiment": "Rất tích cực",
                        "positive_words": positive_count,
                        "negative_words": negative_count
                    })
                    results.append({
                        "comment": text,
                        "published_at": published_at,
                        "author": author,
                        "sentiment": "Rất tiêu cực",
                        "positive_words": positive_count,
                        "negative_words": negative_count
                    })
                else:
                    results.append({
                        "comment": text,
                        "published_at": published_at,
                        "author": author,
                        "sentiment": "Tích cực",
                        "positive_words": positive_count,
                        "negative_words": negative_count
                    })
                    results.append({
                        "comment": text,
                        "published_at": published_at,
                        "author": author,
                        "sentiment": "Tiêu cực",
                        "positive_words": positive_count,
                        "negative_words": negative_count
                    })
                continue

            results.append({
                "comment": text,
                "published_at": published_at,
                "author": author,
                "sentiment": sentiment,
                "positive_words": positive_count,
                "negative_words": negative_count
            })

        except Exception as e:
            print(f"[WARNING] Lỗi phân tích bình luận: {str(e)}")
            results.append({
                "comment": comment_data if isinstance(comment_data, str) else comment_data.get("text", ""),
                "published_at": "",
                "author": "Ẩn danh",
                "sentiment": "Trung lập",
                "positive_words": 0,
                "negative_words": 0
            })
    
    # Sắp xếp và lấy top 3 mỗi loại
    sorted_positive_single = sorted(positive_single_words.items(), key=lambda x: x[1], reverse=True)[:3]
    sorted_positive_compound = sorted(positive_compound_words.items(), key=lambda x: x[1], reverse=True)[:3]
    sorted_negative_single = sorted(negative_single_words.items(), key=lambda x: x[1], reverse=True)[:3]
    sorted_negative_compound = sorted(negative_compound_words.items(), key=lambda x: x[1], reverse=True)[:3]
    
    return {
        "results": results,
        "keyword_stats": {
            "positive_single_words": sorted_positive_single,
            "positive_compound_words": sorted_positive_compound,
            "negative_single_words": sorted_negative_single,
            "negative_compound_words": sorted_negative_compound
        }
    }

def calculate_stats(results):
    stats = {
        "total_comments": len(results),
        "Rất tích cực": 0,
        "Tích cực": 0,
        "Trung lập": 0,
        "Tiêu cực": 0,
        "Rất tiêu cực": 0,
        "total_positive_words": 0,
        "total_negative_words": 0
    }
    
    for item in results:
        # Đảm bảo item là dictionary
        if isinstance(item, dict):
            stats[item.get("sentiment", "Trung lập")] += 1
            stats["total_positive_words"] += item.get("positive_words", 0)
            stats["total_negative_words"] += item.get("negative_words", 0)
    
    return stats

def scrape_google_maps_reviews(url):
    options = webdriver.ChromeOptions()
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")
    options.add_argument("--headless=new")
    options.add_argument("--window-size=1920,1080")
    options.add_argument("--lang=vi")
    options.add_argument("--disable-gpu")
    options.add_argument("--disable-software-rasterizer")
    options.add_experimental_option('excludeSwitches', ['enable-logging'])
    reviews = []
    place_info = {}
    
    try:
        chromedriver_path = r"D:\FPT\Documents\python\DoAnNganh_CamXuc\chromedriver-win64\chromedriver-win64\chromedriver.exe"
        
        if not os.path.exists(chromedriver_path):
            raise FileNotFoundError(f"Không tìm thấy ChromeDriver tại: {chromedriver_path}")
        
        service = Service(executable_path=chromedriver_path)
        driver = webdriver.Chrome(service=service, options=options)
        driver.get(url)
        
        # Chờ trang load hoàn toàn
        wait = WebDriverWait(driver, 30)
        
        # Đóng popup cookie
        try:
            cookie_button = wait.until(EC.element_to_be_clickable(
                (By.XPATH, "//button[contains(., 'Từ chối tất cả') or contains(., 'Reject all')]")
            ))
            cookie_button.click()
            time.sleep(2)
        except:
            print("Không tìm thấy nút cookie, bỏ qua")

        # Lấy thông tin địa điểm
        try:
            place_info['name'] = wait.until(EC.presence_of_element_located(
                (By.XPATH, "//h1[contains(@class, 'DUwDvf lfPIob')]")
            )).text
            
            place_info['rating'] = wait.until(EC.presence_of_element_located(
                (By.XPATH, "//div[contains(@class, 'fontBodyMedium dmRWX')]")
            )).text
            
            place_info['review_count'] = wait.until(EC.presence_of_element_located(
                (By.XPATH, "//button[contains(., 'đánh giá') or contains(., 'reviews')]")
            )).text.split()[0]
            
            try:
                place_info['address'] = wait.until(EC.presence_of_element_located(
                    (By.XPATH, "//button[contains(@data-item-id, 'address')]/following-sibling::div")
                )).text
            except:
                place_info['address'] = "Không có thông tin"
                
            try:
                place_info['website'] = wait.until(EC.presence_of_element_located(
                    (By.XPATH, "//a[contains(@data-item-id, 'authority')]")
                )).get_attribute('href')
            except:
                place_info['website'] = None
                
            try:
                place_info['phone'] = wait.until(EC.presence_of_element_located(
                    (By.XPATH, "//button[contains(@data-item-id, 'phone')]/following-sibling::div")
                )).text
            except:
                place_info['phone'] = "Không có thông tin"
                
        except Exception as e:
            print(f"Không thể lấy thông tin địa điểm: {str(e)}")

        # Mở tab đánh giá
        try:
            driver.execute_script("""
                const buttons = Array.from(document.querySelectorAll('button, div[role="button"]'));
                const reviewBtn = buttons.find(btn => 
                    (btn.textContent && (btn.textContent.includes('Bài đánh giá') || btn.textContent.includes('Reviews'))) ||
                    (btn.getAttribute('aria-label') && (btn.getAttribute('aria-label').includes('Bài đánh giá') || btn.getAttribute('aria-label').includes('Reviews')))
                );
                if (reviewBtn) {
                    reviewBtn.scrollIntoView({behavior: 'smooth', block: 'center'});
                    reviewBtn.click();
                }
            """)
            time.sleep(5)
        except Exception as e:
            print(f"Không thể mở tab đánh giá: {str(e)}")
            driver.quit()
            return place_info, reviews

        # Thu thập đánh giá
        try:
            # Tìm phần tử scrollable chứa reviews
            scrollable_div = wait.until(EC.presence_of_element_located(
                (By.CSS_SELECTOR, "div.m6QErb.DxyBCb.kA9KIf.dS8AEf")
            ))
            
            last_height = driver.execute_script("return arguments[0].scrollHeight", scrollable_div)
            scroll_attempts = 0
            max_attempts = 10
            
            while scroll_attempts < max_attempts:
                # Cuộn xuống đáy phần reviews
                driver.execute_script("arguments[0].scrollTop = arguments[0].scrollHeight", scrollable_div)
                time.sleep(2)
                
                # Click các nút "Xem thêm" trong phần reviews
                more_buttons = scrollable_div.find_elements(By.CSS_SELECTOR, "button.w8nwRe.kyuRq")
                for btn in more_buttons:
                    try:
                        btn.click()
                        time.sleep(0.5)
                    except:
                        continue
                
                # Kiểm tra xem có thêm nội dung không
                new_height = driver.execute_script("return arguments[0].scrollHeight", scrollable_div)
                if new_height == last_height:
                    scroll_attempts += 1
                else:
                    scroll_attempts = 0
                last_height = new_height

            # Thu thập tất cả đánh giá sau khi cuộn
            review_blocks = wait.until(EC.presence_of_all_elements_located(
                (By.CSS_SELECTOR, "div.jftiEf[data-review-id]")
            ))
            
            for block in review_blocks:
                try:
                    # Cuộn phần tử vào view trước khi tương tác
                    driver.execute_script("arguments[0].scrollIntoView({behavior: 'smooth', block: 'center'});", block)
                    
                    # Mở rộng đánh giá nếu có nút "Xem thêm"
                    try:
                        more_button = block.find_element(By.CSS_SELECTOR, "button.w8nwRe.kyuRq")
                        driver.execute_script("arguments[0].click();", more_button)
                        time.sleep(0.3)
                    except:
                        pass
                    
                    # Lấy nội dung đánh giá và ngày đăng
                    comment = block.find_element(By.CSS_SELECTOR, "span.wiI7pd").text
                    published_at = block.find_element(By.CSS_SELECTOR, "span.rsqaWe").text
                    
                    if comment and len(comment) > 5:  # Lọc các đánh giá quá ngắn
                        reviews.append({
                            "text": comment,
                            "published_at": published_at
                        })
                except Exception as e:
                    print(f"Lỗi khi xử lý một đánh giá: {str(e)}")
                    continue
                    
        except Exception as e:
            print(f"Lỗi khi thu thập đánh giá: {str(e)}")

    except Exception as e:
        print(f"Lỗi nghiêm trọng khi thu thập dữ liệu: {str(e)}")
    finally:
        if 'driver' in locals():
            driver.quit()
    
    print(f"Đã thu thập được {len(reviews)} đánh giá")
    return place_info, reviews

def analyze_map_reviews(reviews):
    results = []
    
    # Tải từ điển
    sentiment_dict = load_sentiment_dict('tu-dien.csv')
    if sentiment_dict is None:
        return {
            "results": results,
            "keyword_stats": {
                "positive_single_words": [],
                "positive_compound_words": [],
                "negative_single_words": [],
                "negative_compound_words": []
            }
        }
    
    positive_single_words = {}
    positive_compound_words = {}
    negative_single_words = {}
    negative_compound_words = {}
    
    for review_data in reviews:
        try:
            if isinstance(review_data, str):
                text = review_data
                published_at = ""
            else:
                text = review_data.get("text", "")
                published_at = review_data.get("published_at", "")
            
            text_lower = text.lower()
            positive_count = 0
            negative_count = 0
            
            # Đếm từ ghép trước
            for phrase in list(sentiment_dict['Tích cực']) + list(sentiment_dict['Tiêu cực']):
                if len(phrase.split()) > 1:  # Từ ghép
                    count = text_lower.count(phrase)
                    if count > 0:
                        if phrase in sentiment_dict['Tích cực']:
                            positive_count += count
                            positive_compound_words[phrase] = positive_compound_words.get(phrase, 0) + count
                        else:
                            negative_count += count
                            negative_compound_words[phrase] = negative_compound_words.get(phrase, 0) + count
            
            # Đếm từ đơn
            words = re.findall(r'\b[\wÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝàáâãèéêìíòóôõùúýĂăĐđĨĩŨũƠơƯưẠ-ỹ]+\b', text_lower)
            
            for word in words:
                if word in sentiment_dict['Tích cực'] and len(word.split()) == 1:
                    positive_count += 1
                    positive_single_words[word] = positive_single_words.get(word, 0) + 1
                elif word in sentiment_dict['Tiêu cực'] and len(word.split()) == 1:
                    negative_count += 1
                    negative_single_words[word] = negative_single_words.get(word, 0) + 1
            
            # Logic phân loại cảm xúc
            if positive_count == 0 and negative_count == 0:
                sentiment = "Trung lập"
            elif positive_count >= 3 and negative_count == 0:
                sentiment = "Rất tích cực"
            elif negative_count >= 3 and positive_count == 0:
                sentiment = "Rất tiêu cực"
            elif positive_count > negative_count:
                sentiment = "Tích cực"
            elif negative_count > positive_count:
                sentiment = "Tiêu cực"
            else:
                if positive_count >= 3:
                    results.append({
                        "review": text if isinstance(review_data, str) else review_data.get("text", ""),
                        "published_at": published_at,
                        "sentiment": "Rất tích cực",
                        "positive_words": positive_count,
                        "negative_words": negative_count
                    })
                    results.append({
                        "review": text if isinstance(review_data, str) else review_data.get("text", ""),
                        "published_at": published_at,
                        "sentiment": "Rất tiêu cực",
                        "positive_words": positive_count,
                        "negative_words": negative_count
                    })
                else:
                    results.append({
                        "review": text if isinstance(review_data, str) else review_data.get("text", ""),
                        "published_at": published_at,
                        "sentiment": "Tích cực",
                        "positive_words": positive_count,
                        "negative_words": negative_count
                    })
                    results.append({
                        "review": text if isinstance(review_data, str) else review_data.get("text", ""),
                        "published_at": published_at,
                        "sentiment": "Tiêu cực",
                        "positive_words": positive_count,
                        "negative_words": negative_count
                    })
                continue

            results.append({
                "review": text if isinstance(review_data, str) else review_data.get("text", ""),
                "published_at": published_at,
                "sentiment": sentiment,
                "positive_words": positive_count,
                "negative_words": negative_count
            })

        except Exception as e:
            print(f"[WARNING] Lỗi phân tích đánh giá: {str(e)}")
            results.append({
                "review": review_data if isinstance(review_data, str) else review_data.get("text", ""),
                "published_at": "",
                "sentiment": "Trung lập",
                "positive_words": 0,
                "negative_words": 0
            })
    
    # Sắp xếp và lấy top 3 mỗi loại
    sorted_positive_single = sorted(positive_single_words.items(), key=lambda x: x[1], reverse=True)[:3]
    sorted_positive_compound = sorted(positive_compound_words.items(), key=lambda x: x[1], reverse=True)[:3]
    sorted_negative_single = sorted(negative_single_words.items(), key=lambda x: x[1], reverse=True)[:3]
    sorted_negative_compound = sorted(negative_compound_words.items(), key=lambda x: x[1], reverse=True)[:3]
    
    return {
        "results": results,
        "keyword_stats": {
            "positive_single_words": sorted_positive_single,
            "positive_compound_words": sorted_positive_compound,
            "negative_single_words": sorted_negative_single,
            "negative_compound_words": sorted_negative_compound
        }
    }

def calculate_map_stats(results):
    stats = {
        "total_comments": len(results),
        "Rất tích cực": 0,
        "Tích cực": 0,
        "Trung lập": 0,
        "Tiêu cực": 0,
        "Rất tiêu cực": 0,
        "total_positive_words": 0,
        "total_negative_words": 0
    }
    
    for item in results:
        # Đảm bảo item là dictionary
        if isinstance(item, dict):
            stats[item.get("sentiment", "Trung lập")] += 1
            stats["total_positive_words"] += item.get("positive_words", 0)
            stats["total_negative_words"] += item.get("negative_words", 0)
    
    return stats

# Thêm route để lấy danh sách từ điển
@app.route('/get-dictionary', methods=['GET'])
@login_required
def get_dictionary():
    try:
        words = []
        with open('tu-dien.csv', mode='r', encoding='utf-8-sig') as csvfile:
            reader = csv.DictReader(csvfile)
            for row in reader:
                words.append({
                    'keyword': row['Từ khóa'],
                    'sentiment': row['Cảm xúc']
                })
        return jsonify(words)
    except Exception as e:
        return jsonify({"error": str(e)}), 500

# Route thêm từ vào từ điển (admin)
@app.route('/add-word', methods=['POST'])
@admin_required
def add_word():
    try:
        data = request.json
        word = data.get('word', '').strip()
        sentiment = data.get('sentiment', '')
        
        if not word:
            return jsonify({
                "success": False, 
                "message": "Vui lòng nhập từ khóa cần thêm."
            }), 400
            
        if sentiment not in ['Tích cực', 'Tiêu cực']:
            return jsonify({
                "success": False,
                "message": "Loại cảm xúc không hợp lệ. Chọn 'Tích cực' hoặc 'Tiêu cực'."
            }), 400

        # Kiểm tra từ đã tồn tại
        with open('tu-dien.csv', mode='r', encoding='utf-8-sig') as csvfile:
            reader = csv.DictReader(csvfile)
            for row in reader:
                if row['Từ khóa'].lower() == word.lower():
                    return jsonify({
                        "success": False,
                        "message": f"Từ '{word}' đã tồn tại trong từ điển với cảm xúc '{row['Cảm xúc']}'."
                    }), 400

        # Thêm từ mới
        with open('tu-dien.csv', mode='a', encoding='utf-8-sig', newline='') as csvfile:
            writer = csv.writer(csvfile)
            writer.writerow([word, sentiment])

        # Ghi log vào database
        conn = get_db_connection()
        conn.execute('''INSERT INTO dictionary_updates (user_id, action, word, sentiment)
            VALUES (?, ?, ?, ?)''', 
            (session['user_id'], 'add', word, sentiment))
        conn.commit()
        conn.close()

        return jsonify({
            "success": True,
            "message": f"Đã thêm từ '{word}' vào từ điển với cảm xúc '{sentiment}' thành công."
        })
    except Exception as e:
        return jsonify({
            "success": False,
            "message": f"Có lỗi xảy ra khi thêm từ: {str(e)}"
        }), 500

# Route xóa từ khỏi từ điển (admin)
@app.route('/delete-word', methods=['POST'])
@admin_required
def delete_word():
    try:
        data = request.json
        word_to_delete = data.get('word', '').strip()

        if not word_to_delete:
            return jsonify({
                "success": False, 
                "message": "Vui lòng chọn từ cần xóa."
            }), 400

        # Đọc và ghi lại file
        rows = []
        deleted = False
        
        with open('tu-dien.csv', mode='r', encoding='utf-8-sig') as csvfile:
            reader = csv.DictReader(csvfile)
            for row in reader:
                if row['Từ khóa'].lower() != word_to_delete.lower():
                    rows.append([row['Từ khóa'], row['Cảm xúc']])
                else:
                    deleted = True
                    deleted_sentiment = row['Cảm xúc']

        if not deleted:
            return jsonify({
                "success": False,
                "message": f"Không tìm thấy từ '{word_to_delete}' trong từ điển."
            }), 404

        # Ghi lại file
        with open('tu-dien.csv', mode='w', encoding='utf-8-sig', newline='') as csvfile:
            writer = csv.writer(csvfile)
            writer.writerow(['Từ khóa', 'Cảm xúc'])
            writer.writerows(rows)

        # Ghi log vào database
        conn = get_db_connection()
        conn.execute('''INSERT INTO dictionary_updates (user_id, action, word, sentiment)
            VALUES (?, ?, ?, ?)''', 
            (session['user_id'], 'delete', word_to_delete, deleted_sentiment))
        conn.commit()
        conn.close()

        return jsonify({
            "success": True,
            "message": f"Đã xóa từ '{word_to_delete}' khỏi từ điển thành công."
        })
    except Exception as e:
        return jsonify({
            "success": False,
            "message": f"Có lỗi xảy ra khi xóa từ: {str(e)}"
        }), 500
        
        
# lịch sử cập nhật
@app.route('/admin/dictionary-history')
@login_required
@admin_required
def dictionary_history():
    conn = get_db_connection()
    history = conn.execute('''SELECT du.*, u.username 
        FROM dictionary_updates du
        JOIN users u ON du.user_id = u.id
        ORDER BY du.timestamp DESC''').fetchall()
    conn.close()
    return render_template('dictionary_history.html', history=history)

def log_user_activity(user_id, activity_type, details=None, platform=None, target_id=None):
    """Ghi lại hoạt động của người dùng vào database"""
    try:
        conn = get_db_connection()
        conn.execute('''INSERT INTO user_activities 
                     (user_id, activity_type, details, platform, target_id)
                     VALUES (?, ?, ?, ?, ?)''',
                     (user_id, activity_type, details, platform, target_id))
        conn.commit()
        conn.close()
        return True
    except Exception as e:
        print(f"Lỗi khi ghi log hoạt động: {str(e)}")
        return False
    
@app.route('/user/history')
@login_required
def user_history():
    conn = get_db_connection()
    activities = conn.execute('''
        SELECT * FROM user_activities 
        WHERE user_id = ? 
        ORDER BY timestamp DESC
        LIMIT 50
    ''', (session['user_id'],)).fetchall()
    conn.close()
    return render_template('user_history.html', activities=activities)

def analyze_keywords(results):
    """
    Phân tích và thống kê các từ khóa tích cực và tiêu cực xuất hiện nhiều nhất
    Phân biệt từ đơn (1 từ) và từ ghép (2+ từ)
    """
    positive_single_words = {}
    positive_compound_words = {}
    negative_single_words = {}
    negative_compound_words = {}
    
    # Tải từ điển với cả từ ghép
    sentiment_dict = load_sentiment_dict('tu-dien.csv')
    
    for item in results:
        text = item.get("comment", "") or item.get("review", "")
        text_lower = text.lower()
        
        # Kiểm tra từ ghép trước (ưu tiên từ dài hơn)
        for phrase in sentiment_dict['Tích cực'] + sentiment_dict['Tiêu cực']:
            if len(phrase.split()) > 1:  # Đây là từ ghép
                count = text_lower.count(phrase)
                if count > 0:
                    sentiment = 'Tích cực' if phrase in sentiment_dict['Tích cực'] else 'Tiêu cực'
                    if sentiment == 'Tích cực':
                        positive_compound_words[phrase] = positive_compound_words.get(phrase, 0) + count
                    else:
                        negative_compound_words[phrase] = negative_compound_words.get(phrase, 0) + count
        
        # Kiểm tra từ đơn
        words = re.findall(r'\b[\wÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝàáâãèéêìíòóôõùúýĂăĐđĨĩŨũƠơƯưẠ-ỹ]+\b', text_lower)
        
        for word in words:
            if word in sentiment_dict['Tích cực'] and len(word.split()) == 1:
                positive_single_words[word] = positive_single_words.get(word, 0) + 1
            elif word in sentiment_dict['Tiêu cực'] and len(word.split()) == 1:
                negative_single_words[word] = negative_single_words.get(word, 0) + 1
    
    # Sắp xếp và lấy top 3 mỗi loại
    sorted_positive_single = sorted(positive_single_words.items(), key=lambda x: x[1], reverse=True)[:3]
    sorted_positive_compound = sorted(positive_compound_words.items(), key=lambda x: x[1], reverse=True)[:3]
    sorted_negative_single = sorted(negative_single_words.items(), key=lambda x: x[1], reverse=True)[:3]
    sorted_negative_compound = sorted(negative_compound_words.items(), key=lambda x: x[1], reverse=True)[:3]
    
    return {
        "positive_single_words": sorted_positive_single,
        "positive_compound_words": sorted_positive_compound,
        "negative_single_words": sorted_negative_single,
        "negative_compound_words": sorted_negative_compound
    }

#################################################Cungbandulich############################################3
@app.route('/cungbandulich')
@login_required
def cungbandulich_analysis():
    return render_template('cungbandulich.html')

@app.route('/analyze-cungbandulich', methods=['POST'])
def analyze_cungbandulich():
    try:
        article_url = request.json.get('article_url', '').strip()
        if not article_url:
            return jsonify({"error": "URL bài viết không được để trống"}), 400

        if "cungbandulich.com" not in article_url:
            return jsonify({"error": "URL phải từ trang cungbandulich.com"}), 400

        # Lấy thông tin bài viết và bình luận
        article_info, comments = scrape_cungbandulich_comments(article_url)
        
        if not comments:
            return jsonify({
                "error": "Không tìm thấy bình luận nào. Có thể bài viết không có bình luận hoặc cấu trúc trang đã thay đổi.",
                "article_info": article_info
            }), 404

        if SENTIMENT_DICT is None:
            return jsonify({"error": "Không thể tải từ điển cảm xúc!"}), 500

        # Sửa lại phần này - đảm bảo comments là danh sách các dictionary
        formatted_comments = []
        for comment in comments:
            if isinstance(comment, dict):
                formatted_comments.append(comment)
            else:
                # Nếu comment là chuỗi, chuyển thành dictionary
                formatted_comments.append({
                    "text": comment,
                    "published_at": "",
                    "author": "Ẩn danh"
                })

        results = analyze_comments(formatted_comments)
        stats = calculate_stats(results["results"])
        keyword_stats = results["keyword_stats"]

        if 'user_id' in session:
            log_user_activity(
                session['user_id'],
                'analyze_cungbandulich',
                f"Phân tích bài viết: {article_info.get('title', '')}",
                'cungbandulich',
                article_url
            )
            
        return jsonify({
            "article_info": article_info,
            "results": results["results"],
            "stats": stats,
            "keyword_stats": keyword_stats,
            "total_comments": len(comments)
        })

    except Exception as e:
        return jsonify({"error": f"Lỗi server: {str(e)}"}), 500

def scrape_cungbandulich_comments(url):
    options = webdriver.ChromeOptions()
    options.add_argument("--headless")
    options.add_argument("--disable-gpu")
    options.add_argument("--window-size=1920,1080")
    options.add_argument("--lang=vi")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")
    options.add_experimental_option('excludeSwitches', ['enable-logging'])
    
    comments = []
    article_info = {}
    
    # Sử dụng ChromeDriver có sẵn
    chromedriver_path = r"D:\FPT\Documents\python\DoAnNganh_CamXuc\chromedriver-win64\chromedriver-win64\chromedriver.exe"
    
    if not os.path.exists(chromedriver_path):
        print("Không tìm thấy ChromeDriver tại đường dẫn đã chỉ định")
        return article_info, comments
    
    try:
        service = Service(executable_path=chromedriver_path)
        driver = webdriver.Chrome(service=service, options=options)
        print(f"Đang truy cập: {url}")
        driver.get(url)
        
        # Chờ trang load
        time.sleep(5)
        
        # Lấy thông tin bài viết từ tiêu đề
        try:
            title_element = driver.find_element(By.CSS_SELECTOR, "div.sub-head h2 a")
            article_info['title'] = title_element.text.strip()
            print(f"Tiêu đề bài viết: {article_info['title']}")
        except:
            try:
                article_info['title'] = driver.find_element(By.TAG_NAME, "h1").text
            except:
                article_info['title'] = "Không xác định"
        
        # TÌM BÌNH LUẬN THEO CẤU TRÚC phpBB
        print("Đang tìm bình luận theo cấu trúc phpBB...")
        
        # Tìm tất cả các postbody (bao gồm cả bài viết gốc và bình luận)
        postbodies = driver.find_elements(By.CSS_SELECTOR, "div.postbody")
        print(f"Tìm thấy {len(postbodies)} postbody elements")
        
        for i, postbody in enumerate(postbodies):
            try:
                # Tìm thông tin author
                author = "Ẩn danh"
                try:
                    author_element = postbody.find_element(By.CSS_SELECTOR, "p.author a.username-coloured, p.author a.username, p.author strong a")
                    author = author_element.text.strip()
                except:
                    try:
                        author_element = postbody.find_element(By.CSS_SELECTOR, "p.author")
                        author_text = author_element.text.strip()
                        # Extract author từ text "gửi bởi author_name"
                        if "gửi bởi" in author_text:
                            author = author_text.split("gửi bởi")[1].strip().split()[0]
                    except:
                        pass
                
                # Tìm thời gian đăng
                post_time = ""
                try:
                    time_element = postbody.find_element(By.CSS_SELECTOR, "p.author")
                    time_text = time_element.text.strip()
                    # Extract time từ text (thường ở cuối)
                    time_parts = time_text.split()
                    if len(time_parts) >= 4:
                        # Lấy phần ngày tháng (các từ cuối)
                        post_time = " ".join(time_parts[-4:])
                except:
                    pass
                
                # Tìm nội dung bình luận
                content_text = ""
                try:
                    content_element = postbody.find_element(By.CSS_SELECTOR, "div.content")
                    content_text = content_element.text.strip()
                    
                    # Lọc bỏ chữ ký nếu có trong content
                    try:
                        signature = postbody.find_element(By.CSS_SELECTOR, "div.signature")
                        signature_text = signature.text.strip()
                        content_text = content_text.replace(signature_text, "").strip()
                    except:
                        pass
                except:
                    # Thử tìm nội dung trong các thẻ khác
                    try:
                        content_element = postbody.find_element(By.XPATH, ".//*[contains(@class, 'post') or contains(@class, 'message')]")
                        content_text = content_element.text.strip()
                    except:
                        print(f"Không tìm thấy nội dung cho post {i}")
                        continue
                
                # Chỉ thêm nếu nội dung có ý nghĩa (không phải trống hoặc quá ngắn)
                if len(content_text) > 20 and not any(word in content_text.lower() for word in ["trả lời", "reply", "chỉnh sửa", "sửa lần"]):
                    comments.append({
                        "text": content_text,
                        "author": author,
                        "published_at": post_time or datetime.now().isoformat()
                    })
                    print(f"Đã thêm post {i+1} từ {author}: {content_text[:50]}...")
                
            except Exception as e:
                print(f"Lỗi xử lý post {i}: {str(e)}")
                continue
        
        # Nếu không tìm thấy bình luận theo cấu trúc chuẩn, thử cách khác
        if len(comments) == 0:
            print("Không tìm thấy bình luận theo cấu trúc chuẩn, thử phương pháp khác...")
            
            # Thử tìm tất cả các div có class chứa "post" hoặc "message"
            alternative_selectors = [
                "div[class*='post']",
                "div[class*='message']", 
                "div[class*='content']",
                "td[class*='post']",
                "td[class*='message']"
            ]
            
            for selector in alternative_selectors:
                try:
                    elements = driver.find_elements(By.CSS_SELECTOR, selector)
                    for element in elements:
                        try:
                            text = element.text.strip()
                            if (len(text) > 50 and 
                                not any(word in text.lower() for word in ["đăng nhập", "đăng ký", "trang chủ", "danh mục", "diễn đàn", "search", "tìm kiếm"]) and
                                any(word in text.lower() for word in ["tôi", "mình", "bạn", "anh", "chị", "em", "rất", "quá", "đã", "sẽ", ":)"])):
                                
                                comments.append({
                                    "text": text,
                                    "author": "Thành viên diễn đàn",
                                    "published_at": datetime.now().isoformat()
                                })
                        except:
                            continue
                except:
                    continue
            
            print(f"Tìm thấy {len(comments)} bình luận bằng phương pháp thay thế")
        
        # Lọc trùng lặp
        if comments:
            unique_comments = []
            seen_texts = set()
            for comment in comments:
                if comment['text'] not in seen_texts:
                    seen_texts.add(comment['text'])
                    unique_comments.append(comment)
            
            comments = unique_comments
            print(f"Số bình luận sau khi lọc trùng: {len(comments)}")
            
    except Exception as e:
        print(f"Lỗi khi thu thập dữ liệu: {str(e)}")
        import traceback
        traceback.print_exc()
    finally:
        if 'driver' in locals():
            try:
                driver.quit()
            except:
                pass
    
    print(f"Tổng số bình luận thu thập được: {len(comments)}")
    
    return article_info, comments
###################################FACCEBOOK _ TIKTOK ####################################################3
# Thêm các import cần thiết
import facebook
import requests
from facebook import GraphAPI

# Facebook API Config
# app.py
from config import FACEBOOK_ACCESS_TOKEN, FACEBOOK_API_VERSION

@app.route('/facebook')
@login_required
def facebook_analysis():
    return render_template('facebook.html')

# Sửa hàm extract_facebook_post_id
def extract_facebook_post_id(post_url):
    try:
        # Kiểm tra URL có phải Facebook không
        if "facebook.com" not in post_url.lower():
            return None

        # Chuẩn hóa URL - loại bỏ fragment và các tham số query không cần thiết
        post_url = post_url.split('#')[0]
        
        # Các pattern URL Facebook
        patterns = [
            # Dạng mới: https://www.facebook.com/username/posts/phid...
            r'(?:https?:\/\/)?(?:www\.|m\.)?facebook\.com\/[^\/]+\/posts\/([a-zA-Z0-9_-]+)',
            
            # Dạng nhóm: https://www.facebook.com/groups/groupname/posts/phid...
            r'(?:https?:\/\/)?(?:www\.|m\.)?facebook\.com\/groups\/[^\/]+\/posts\/([a-zA-Z0-9_-]+)',
            
            # Dạng cũ với ID số
            r'(?:https?:\/\/)?(?:www\.|m\.)?facebook\.com\/[^\/]+\/(?:posts|photos|videos)\/(\d+)',
            
            # Dạng permalink
            r'(?:https?:\/\/)?(?:www\.|m\.)?facebook\.com\/permalink\.php\?story_fbid=(\d+)',
            
            # Dạng ảnh
            r'(?:https?:\/\/)?(?:www\.|m\.)?facebook\.com\/photo\.php\?fbid=(\d+)'
        ]

        for pattern in patterns:
            match = re.search(pattern, post_url)
            if match and match.group(1):
                # Lọc bỏ các tham số query nếu có trong ID
                post_id = match.group(1).split('?')[0].split('&')[0]
                if post_id:  # Đảm bảo ID không rỗng
                    return post_id

        return None
    except Exception as e:
        print(f"Lỗi khi trích xuất post ID: {str(e)}")
        return None

# Sửa hàm analyze_facebook để kiểm tra URL kỹ hơn
@app.route('/analyze-facebook', methods=['POST'])
def analyze_facebook():
    try:
        post_url = request.json.get('post_url', '').strip()
        if not post_url:
            return jsonify({
                "error": "Vui lòng nhập URL bài viết Facebook!",
                "code": "MISSING_URL",
                "example": "https://www.facebook.com/username/posts/123456",
                "valid_formats": [
                    "https://www.facebook.com/username/posts/123456",
                    "https://www.facebook.com/username/posts/phid...",
                    "https://www.facebook.com/groups/groupname/posts/123456",
                    "https://www.facebook.com/permalink.php?story_fbid=123456"
                ]
            }), 400

        post_id = extract_facebook_post_id(post_url)
        if not post_id:
            return jsonify({
                "error": f"Không thể trích xuất ID bài viết từ URL. Facebook có thể đã thay đổi định dạng URL.",
                "code": "INVALID_FACEBOOK_URL",
                "received_url": post_url,
                "suggestion": "Vui lòng thử với URL bài viết công khai khác hoặc liên hệ hỗ trợ"
            }), 400

        # Tiếp tục xử lý với post_id...

        if not FACEBOOK_ACCESS_TOKEN:
            return jsonify({
                "error": "Cấu hình Facebook API chưa đúng!",
                "code": "API_CONFIG_ERROR"
            }), 500

        post_info = get_facebook_post_info(post_id)
        if not post_info:
            return jsonify({
                "error": "Không thể lấy thông tin bài viết. Có thể bài viết không tồn tại hoặc không công khai.",
                "code": "POST_INFO_ERROR"
            }), 500

        comments = get_facebook_comments(post_id)
        if not comments:
            return jsonify({
                "error": "Không tìm thấy bình luận nào! Có thể bài viết không có bình luận hoặc bình luận không công khai.",
                "code": "NO_COMMENTS"
            }), 404
        
        if not verify_facebook_token():
            return jsonify({
               "error": "Token không đủ quyền truy cập",
                "required_permissions": REQUIRED_PERMISSIONS
            }), 403

        if SENTIMENT_DICT is None:
            return jsonify({
                "error": "Không thể tải từ điển cảm xúc!",
                "code": "DICTIONARY_ERROR"
            }), 500

        results = analyze_comments(comments)
        stats = calculate_stats(results)
        
        return jsonify({
            "post_info": post_info,
            "results": results,
            "stats": stats,
            "total_comments": len(comments)
        })

    except facebook.GraphAPIError as e:
        error_message = str(e)
        if "access token" in error_message.lower():
            return jsonify({
                "error": "Lỗi xác thực Facebook API. Token có thể đã hết hạn hoặc không hợp lệ.",
                "code": "FACEBOOK_AUTH_ERROR"
            }), 500
        return jsonify({
            "error": f"Lỗi Facebook API: {error_message}",
            "code": "FACEBOOK_API_ERROR"
        }), 500
    except Exception as e:
        return jsonify({
            "error": f"Lỗi hệ thống: {str(e)}",
            "code": "SERVER_ERROR"
        }), 500

def analyze_facebook_comments(comments):
    results = []
    for comment_data in comments:
        try:
            text = comment_data["text"].lower()
            published_at = comment_data.get("published_at", "")
            words = re.findall(r'\w+', text)
            
            positive_count = 0
            negative_count = 0
            
            for word in words:
                if word in SENTIMENT_DICT['Tích cực']:
                    positive_count += 1
                elif word in SENTIMENT_DICT['Tiêu cực']:
                    negative_count += 1
            
            # Logic phân loại mới với 5 mức độ cảm xúc
            if positive_count == 0 and negative_count == 0:
                sentiment = "Trung lập"
            elif positive_count >= 3 and negative_count == 0:
                sentiment = "Rất tích cực"
            elif negative_count >= 3 and positive_count == 0:
                sentiment = "Rất tiêu cực"
            elif positive_count > negative_count:
                sentiment = "Tích cực"
            elif negative_count > positive_count:
                sentiment = "Tiêu cực"
            else:  # positive_count == negative_count (bằng nhau)
                # Thêm vào cả hai danh sách nếu số lượng bằng nhau
                if positive_count >= 3:  # Nếu từ 3 từ trở lên
                    results.append({
                        "comment": comment_data["text"],
                        "published_at": published_at,
                        "sentiment": "Rất tích cực",
                        "positive_words": positive_count,
                        "negative_words": negative_count
                    })
                    results.append({
                        "comment": comment_data["text"],
                        "published_at": published_at,
                        "sentiment": "Rất tiêu cực",
                        "positive_words": positive_count,
                        "negative_words": negative_count
                    })
                else:  # Nếu dưới 3 từ
                    results.append({
                        "comment": comment_data["text"],
                        "published_at": published_at,
                        "sentiment": "Tích cực",
                        "positive_words": positive_count,
                        "negative_words": negative_count
                    })
                    results.append({
                        "comment": comment_data["text"],
                        "published_at": published_at,
                        "sentiment": "Tiêu cực",
                        "positive_words": positive_count,
                        "negative_words": negative_count
                    })
                continue  # Bỏ qua phần thêm cuối cùng

            results.append({
                "comment": comment_data["text"],
                "published_at": published_at,
                "sentiment": sentiment,
                "positive_words": positive_count,
                "negative_words": negative_count
            })

        except Exception as e:
            print(f"[WARNING] Lỗi phân tích bình luận Facebook: {str(e)}")
            results.append({
                "comment": comment_data["text"],
                "published_at": "",
                "sentiment": "Trung lập",
                "positive_words": 0,
                "negative_words": 0
            })
    
    return results
# Sửa hàm get_facebook_post_info
def get_facebook_post_info(post_id):
    try:
        graph = GraphAPI(
            access_token=FACEBOOK_ACCESS_TOKEN,
            version=FACEBOOK_API_VERSION
        )
        
        # Sử dụng GET thay vì POST
        post = graph.get_object(
            id=post_id,
            fields='id,message,created_time,from,likes.limit(0).summary(true),comments.limit(0).summary(true)'
        )
        
        if not post.get('id'):
            # Thử phương pháp scrape nếu API thất bại
            post = graph.get_object(
                id=f"?id={post_id}",
                fields='id,message',
                scrape=True
            )
            
        return post
        
        # Kiểm tra và xử lý dữ liệu trả về
        if not post.get('id'):
            raise ValueError("Không lấy được thông tin bài viết")
            
        return {
            "id": post.get('id'),
            "message": post.get('message', 'Bài viết không có nội dung văn bản'),
            "created_time": post.get('created_time'),
            "author": post.get('from', {}).get('name', 'Không xác định'),
            "like_count": post.get('likes', {}).get('summary', {}).get('total_count', 0),
            "comment_count": post.get('comments', {}).get('summary', {}).get('total_count', 0)
        }
    except facebook.GraphAPIError as e:
        print(f"Lỗi Facebook API: {str(e)}")
        return None
    except Exception as e:
        print(f"Lỗi khi lấy thông tin bài viết: {str(e)}")
        return None

def verify_facebook_token():
    graph = GraphAPI(FACEBOOK_ACCESS_TOKEN)
    try:
        permissions = graph.get_object('/me/permissions')
        missing_perms = [p for p in REQUIRED_PERMISSIONS 
                       if p not in permissions['data'][0]]
        if missing_perms:
            raise Exception(f"Thiếu quyền: {', '.join(missing_perms)}")
    except Exception as e:
        print(f"Lỗi kiểm tra token: {str(e)}")
        return False
    return True

# Sửa hàm get_facebook_comments
def get_facebook_comments(post_id, limit=100):
    try:
        if not FACEBOOK_ACCESS_TOKEN:
            raise ValueError("Facebook Access Token chưa được cấu hình")
            
        graph = GraphAPI(access_token=FACEBOOK_ACCESS_TOKEN, version=FACEBOOK_API_VERSION)
        comments = []
        next_page = None
        
        while len(comments) < limit:
            # Lấy comments với pagination
            params = {
                'fields': 'id,message,created_time,from',
                'limit': min(limit - len(comments), 100)  # Facebook cho phép tối đa 100 comments mỗi lần
            }
            
            if next_page:
                response = requests.get(next_page).json()
            else:
                response = graph.get_object(
                    id=f"{post_id}/comments",
                    **params
                )
            
            if 'data' in response:
                for comment in response['data']:
                    comments.append({
                        "text": comment.get('message', ''),
                        "published_at": comment.get('created_time'),
                        "author": comment.get('from', {}).get('name', 'Ẩn danh')
                    })
            
            # Kiểm tra nếu đã đủ số lượng hoặc không còn trang tiếp theo
            if len(comments) >= limit or 'paging' not in response or 'next' not in response['paging']:
                break
                
            next_page = response['paging']['next']
        
        return comments[:limit]  # Đảm bảo không vượt quá giới hạn
    except facebook.GraphAPIError as e:
        print(f"Lỗi Facebook API khi lấy bình luận: {str(e)}")
        return []
    except Exception as e:
        print(f"Lỗi khi lấy bình luận: {str(e)}")
        return []

@app.errorhandler(404)
def not_found(e):
    return jsonify({"error": "Endpoint không tồn tại"}), 404

@app.errorhandler(500)
def server_error(e):
    return jsonify({"error": "Lỗi nội bộ server"}), 500

    
if __name__ == '__main__':
    # Khởi tạo cơ sở dữ liệu
    init_db()
    
    if not os.path.exists('tu-dien.csv'):
        print("Lỗi: Không tìm thấy file tu-dien.csv")
        exit(1)
        
    webbrowser.open('http://127.0.0.1:5000')
    app.run(debug=True)