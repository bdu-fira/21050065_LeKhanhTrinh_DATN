window.currentData = null;

function checkLoginBeforeAction() {
    const isLoggedIn = document.body.dataset.isLoggedIn === 'true';

    if (!isLoggedIn) {
        const confirmLogin = confirm('Bạn cần đăng nhập để sử dụng tính năng này. Đến trang đăng nhập ngay?');
        if (confirmLogin) {
            window.location.href = "/login";
        }
        return false;
    }
    return true;
}
document.addEventListener("DOMContentLoaded", () => {
    const analyzeButton = document.getElementById("analyze-button");
    const youtubeUrlInput = document.getElementById("youtube-url");
    const notification = document.getElementById("notification");
    window.currentData = null;
    let selectedTimeRange = "all";

    // Thêm sự kiện cho dropdown lọc thời gian
    const timeFilterBtn = document.getElementById("time-filter-btn");
    const timeOptions = document.querySelector(".time-options");
    const applyFilterBtn = document.getElementById("apply-filter-btn");

    timeFilterBtn.addEventListener("click", () => {
        timeOptions.style.display = timeOptions.style.display === "block" ? "none" : "block";
    });

    document.querySelectorAll(".time-options div").forEach(option => {
        option.addEventListener("click", function() {
            selectedTimeRange = this.getAttribute("data-range");
            document.getElementById("time-filter-text").textContent = this.textContent;
            timeOptions.style.display = "none";
        });
    });

    applyFilterBtn.addEventListener("click", applyTimeFilter);

    document.addEventListener("click", (e) => {
        if (!timeFilterBtn.contains(e.target) && !timeOptions.contains(e.target)) {
            timeOptions.style.display = "none";
        }
    });

    function showNotification(message, isSuccess = true) {
        if (notification) {
            notification.textContent = message;
            notification.className = isSuccess ? "notification success" : "notification error";
            notification.classList.add("show");
            setTimeout(() => notification.classList.remove("show"), 3000);
        }
    }

    function applyTimeFilter() {
        if (!currentData) return;

        const filteredResults = filterByTimeRange(currentData.results, selectedTimeRange);
        const filteredStats = calculateStats(filteredResults);

        displayFilteredResults(filteredResults, filteredStats);
    }

    function filterByTimeRange(results, range) {
        if (range === "all") return results;

        const now = new Date();
        let startDate = new Date();

        switch (range) {
            case "today":
                startDate.setHours(0, 0, 0, 0);
                break;
            case "week":
                startDate.setDate(startDate.getDate() - 7);
                break;
            case "month":
                startDate.setMonth(startDate.getMonth() - 1);
                break;
            case "year":
                startDate.setFullYear(startDate.getFullYear() - 1);
                break;
            default:
                return results;
        }

        return results.filter(item => {
            if (!item.published_at) return false;

            try {
                const itemDate = new Date(item.published_at);
                return itemDate >= startDate;
            } catch {
                return false;
            }
        });
    }

    function displayFilteredResults(results, stats) {
        // Xóa toàn bộ nội dung cũ
        ['very-positive', 'positive', 'neutral', 'negative', 'very-negative'].forEach(type => {
            const content = document.getElementById(`${type}-comments-content`);
            if (content) content.innerHTML = '';
        });

        // Cập nhật header với số lượng mới
        const columns = [
            { id: "very-positive", name: "Rất tích cực", icon: "fa-grin-stars" },
            { id: "positive", name: "Tích cực", icon: "fa-smile" },
            { id: "neutral", name: "Trung lập", icon: "fa-meh" },
            { id: "negative", name: "Tiêu cực", icon: "fa-frown" },
            { id: "very-negative", name: "Rất tiêu cực", icon: "fa-angry" }
        ];

        columns.forEach(col => {
            const count = results.filter(item => item.sentiment === col.name).length;
            const container = document.getElementById(`${col.id}-comments`);
            if (container) {
                container.querySelector('.comment-header').innerHTML = `
                <span><i class="fas ${col.icon}"></i> ${col.name} (${count} bình luận)</span>
                <button class="toggle-btn" onclick="toggleComments('${col.id}')">Hiển thị</button>
            `;
            }
        });

        // Hiển thị kết quả đã lọc
        results.forEach(item => {
            const element = createCommentElement(
                item.comment,
                item.sentiment,
                item.positive_words,
                item.negative_words,
                item.published_at
            );

            let containerId;
            switch (item.sentiment) {
                case "Rất tích cực":
                    containerId = "very-positive-comments-content";
                    break;
                case "Tích cực":
                    containerId = "positive-comments-content";
                    break;
                case "Trung lập":
                    containerId = "neutral-comments-content";
                    break;
                case "Tiêu cực":
                    containerId = "negative-comments-content";
                    break;
                case "Rất tiêu cực":
                    containerId = "very-negative-comments-content";
                    break;
                default:
                    containerId = "neutral-comments-content";
            }

            const container = document.getElementById(containerId);
            if (container) {
                container.appendChild(element);
            }
        });

        displayStats(stats, selectedTimeRange);
    }

    function displayVideoInfo(videoInfo) {
        const videoContainer = document.getElementById("video-info-container");
        if (!videoInfo || !videoContainer) return;

        videoContainer.innerHTML = `
            <div class="video-info-card">
                <div class="video-thumbnail">
                    <img src="${videoInfo.thumbnail}" alt="Video thumbnail">
                </div>
                <div class="video-details">
                    <h3>${videoInfo.title}</h3>
                    <p><strong>Kênh:</strong> ${videoInfo.channel}</p>
                    <div class="video-stats">
                        <span><i class="fas fa-eye"></i> ${Number(videoInfo.view_count).toLocaleString()} lượt xem</span>
                        <span><i class="fas fa-thumbs-up"></i> ${Number(videoInfo.like_count).toLocaleString()}</span>
                        <span><i class="fas fa-comments"></i> ${Number(videoInfo.comment_count).toLocaleString()} bình luận</span>
                    </div>
                    <p><small>Đăng tải: ${new Date(videoInfo.published_at).toLocaleDateString()}</small></p>
                </div>
            </div>
        `;
    }

    function clearResults() {
        const columns = ["very-positive", "positive", "neutral", "negative", "very-negative"];
        columns.forEach(col => {
            const container = document.getElementById(`${col}-comments`);
            if (container) container.innerHTML = "";
        });

        const statsContainer = document.getElementById("stats-container");
        if (statsContainer) statsContainer.innerHTML = "";

        const videoInfoContainer = document.getElementById("video-info-container");
        if (videoInfoContainer) videoInfoContainer.innerHTML = "";
    }

    function createCommentElement(comment, sentiment, positive, negative, published_at) {
        const li = document.createElement("div");
        li.className = "comment-item";

        const formattedDate = formatDate(published_at);

        li.innerHTML = `
            <div class="comment-text">${comment}</div>
            <div class="comment-meta">
                <span class="comment-time">${formattedDate}</span>
                <div class="word-count">
                    <span class="positive-count">👍 ${positive}</span>
                    <span class="negative-count">👎 ${negative}</span>
                </div>
            </div>
        `;

        if (sentiment === "Tích cực") {
            li.style.borderLeftColor = "var(--positive-color)";
        } else if (sentiment === "Tiêu cực") {
            li.style.borderLeftColor = "var(--negative-color)";
        } else {
            li.style.borderLeftColor = "var(--neutral-color)";
        }

        return li;
    }

    function formatDate(dateString) {
        if (!dateString) return "Không có ngày";
        try {
            const date = new Date(dateString);
            return date.toLocaleDateString('vi-VN', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch {
            return dateString;
        }
    }

    function calculateStats(results) {
        const stats = {
            "total_comments": results.length,
            "Rất tích cực": 0,
            "Tích cực": 0,
            "Trung lập": 0,
            "Tiêu cực": 0,
            "Rất tiêu cực": 0,
            "total_positive_words": 0,
            "total_negative_words": 0
        };

        for (const item of results) {
            stats[item.sentiment]++;
            stats["total_positive_words"] += item.positive_words;
            stats["total_negative_words"] += item.negative_words;
        }

        return stats;
    }

    function displayStats(stats, timeRange = "all") {
        const statsContainer = document.getElementById("stats-container");
        if (!statsContainer) return;

        const total = stats.total_comments || stats.total_reviews;
        const veryPositivePercent = total > 0 ? ((stats['Rất tích cực'] / total) * 100).toFixed(1) : 0;
        const positivePercent = total > 0 ? ((stats['Tích cực'] / total) * 100).toFixed(1) : 0;
        const neutralPercent = total > 0 ? ((stats['Trung lập'] / total) * 100).toFixed(1) : 0;
        const negativePercent = total > 0 ? ((stats['Tiêu cực'] / total) * 100).toFixed(1) : 0;
        const veryNegativePercent = total > 0 ? ((stats['Rất tiêu cực'] / total) * 100).toFixed(1) : 0;

        const timeTextMap = {
            "all": "Tất cả thời gian",
            "today": "Hôm nay",
            "week": "Tuần này",
            "month": "Tháng này",
            "year": "Năm nay"
        };

        statsContainer.innerHTML = `
        <div class="stats">
            <h3>📊 Thống kê <small>(${timeTextMap[timeRange]})</small></h3>
            <div class="stats-with-chart">
                <div class="stats-grid">
                    <div class="stat-card very-positive">
                        <h4>Rất tích cực</h4>
                        <p class="count">${stats['Rất tích cực'] || 0}</p>
                        <p class="percentage-display very-positive-percentage">${veryPositivePercent}%</p>
                        <p class="words">${stats.total_positive_words || 0} từ</p>
                    </div>
                    <div class="stat-card positive">
                        <h4>Tích cực</h4>
                        <p class="count">${stats['Tích cực'] || 0}</p>
                        <p class="percentage-display positive-percentage">${positivePercent}%</p>
                        <p class="words">${stats.total_positive_words || 0} từ</p>
                    </div>
                    <div class="stat-card neutral">
                        <h4>Trung lập</h4>
                        <p class="count">${stats['Trung lập'] || 0}</p>
                        <p class="percentage-display neutral-percentage">${neutralPercent}%</p>
                    </div>
                    <div class="stat-card negative">
                        <h4>Tiêu cực</h4>
                        <p class="count">${stats['Tiêu cực'] || 0}</p>
                        <p class="percentage-display negative-percentage">${negativePercent}%</p>
                        <p class="words">${stats.total_negative_words || 0} từ</p>
                    </div>
                    <div class="stat-card very-negative">
                        <h4>Rất tiêu cực</h4>
                        <p class="count">${stats['Rất tiêu cực'] || 0}</p>
                        <p class="percentage-display very-negative-percentage">${veryNegativePercent}%</p>
                        <p class="words">${stats.total_negative_words || 0} từ</p>
                    </div>
                </div>
                <div class="chart-container">
                    <canvas id="sentimentChart"></canvas>
                </div>
            </div>
            <p class="total">Tổng số: ${total}</p>
        </div>
            <div class="export-actions">
                <button onclick="exportChart()" class="btn btn-primary">
                    <i class="fas fa-download"></i> Xuất đồ thị
                </button>
            </div>        
    `;

        const ctx = document.getElementById('sentimentChart').getContext('2d');
        new Chart(ctx, {
            type: 'pie',
            data: {
                labels: ['Rất tích cực', 'Tích cực', 'Trung lập', 'Tiêu cực', 'Rất tiêu cực'],
                datasets: [{
                    data: [
                        stats['Rất tích cực'] || 0,
                        stats['Tích cực'] || 0,
                        stats['Trung lập'] || 0,
                        stats['Tiêu cực'] || 0,
                        stats['Rất tiêu cực'] || 0
                    ],
                    backgroundColor: [
                        'rgba(46, 125, 50, 0.7)', // Rất tích cực
                        'rgba(76, 175, 80, 0.7)', // Tích cực
                        'rgba(255, 193, 7, 0.7)', // Trung lập
                        'rgba(244, 67, 54, 0.7)', // Tiêu cực
                        'rgba(198, 40, 40, 0.7)' // Rất tiêu cực
                    ],
                    borderColor: [
                        'rgba(46, 125, 50, 1)',
                        'rgba(76, 175, 80, 1)',
                        'rgba(255, 193, 7, 1)',
                        'rgba(244, 67, 54, 1)',
                        'rgba(198, 40, 40, 1)'
                    ],
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: {
                        position: 'bottom',
                    },
                    tooltip: {
                        callbacks: {
                            label: function(context) {
                                const label = context.label || '';
                                const value = context.raw || 0;
                                const total = context.dataset.data.reduce((a, b) => a + b, 0);
                                const percentage = Math.round((value / total) * 100);
                                return `${label}: ${value} (${percentage}%)`;
                            }
                        }
                    }
                }
            }
        });
    }

    function displayKeywordStats(keywordData) {
        const keywordStatsContainer = document.querySelector('.keyword-stats-container');
        if (!keywordStatsContainer) return;

        // Xóa nội dung cũ
        keywordStatsContainer.innerHTML = '';

        // Tạo HTML cho thống kê từ khóa
        const keywordHTML = `
        <div class="keyword-columns">
            <!-- Cột từ tích cực -->
            <div class="keyword-column positive">
                <h4><i class="fas fa-smile"></i> Từ tích cực</h4>
                
                <!-- Từ đơn tích cực -->
                <div class="keyword-category">
                    <h5><i class="fas fa-font"></i> Từ đơn</h5>
                    <div class="keyword-list" id="positive-single-words">
                        ${renderKeywordList(keywordData.positive_single_words || [], 'single')}
                    </div>
                </div>
                
                <!-- Từ ghép tích cực -->
                <div class="keyword-category">
                    <h5><i class="fas fa-text-width"></i> Từ ghép</h5>
                    <div class="keyword-list" id="positive-compound-words">
                        ${renderKeywordList(keywordData.positive_compound_words || [], 'compound')}
                    </div>
                </div>
            </div>
            
            <!-- Cột từ tiêu cực -->
            <div class="keyword-column negative">
                <h4><i class="fas fa-frown"></i> Từ tiêu cực</h4>
                
                <!-- Từ đơn tiêu cực -->
                <div class="keyword-category">
                    <h5><i class="fas fa-font"></i> Từ đơn</h5>
                    <div class="keyword-list" id="negative-single-words">
                        ${renderKeywordList(keywordData.negative_single_words || [], 'single')}
                    </div>
                </div>
                
                <!-- Từ ghép tiêu cực -->
                <div class="keyword-category">
                    <h5><i class="fas fa-text-width"></i> Từ ghép</h5>
                    <div class="keyword-list" id="negative-compound-words">
                        ${renderKeywordList(keywordData.negative_compound_words || [], 'compound')}
                    </div>
                </div>
            </div>
        </div>
    `;

        keywordStatsContainer.innerHTML = keywordHTML;
    }

    function generateConclusions(keywordStats) {
        let conclusions = {
            positive: [],
            negative: []
        };

        // Lấy từ ghép tích cực
        if (keywordStats.positive_compound_words && keywordStats.positive_compound_words.length > 0) {
            conclusions.positive = keywordStats.positive_compound_words.map(item => item[0]);
        }

        // Lấy từ ghép tiêu cực
        if (keywordStats.negative_compound_words && keywordStats.negative_compound_words.length > 0) {
            conclusions.negative = keywordStats.negative_compound_words.map(item => item[0]);
        }

        return conclusions;
    }

    // Thêm hàm hiển thị kết luận
    function displayConclusions(conclusions) {
        const conclusionsContainer = document.getElementById("conclusions-container");
        if (!conclusionsContainer) return;

        let conclusionsHTML = `
        <div class="conclusions-section">
            <h3><i class="fas fa-lightbulb"></i> Kết luận & Đề xuất</h3>
            <div class="conclusions-grid">
    `;

        // Kết luận tích cực
        if (conclusions.positive.length > 0) {
            conclusionsHTML += `
            <div class="conclusion-card positive">
                <h4><i class="fas fa-thumbs-up"></i> Điểm tích cực</h4>
                <p>Tiếp tục phát huy: ${conclusions.positive.join(', ')}</p>
            </div>
        `;
        }

        // Kết luận tiêu cực
        if (conclusions.negative.length > 0) {
            conclusionsHTML += `
            <div class="conclusion-card negative">
                <h4><i class="fas fa-exclamation-triangle"></i> Điểm cần cải thiện</h4>
                <p>Hạn chế và khắc phục: ${conclusions.negative.join(', ')}</p>
            </div>
        `;
        }

        conclusionsHTML += `
            </div>
        </div>
    `;

        conclusionsContainer.innerHTML = conclusionsHTML;
    }

    // Hàm hỗ trợ hiển thị danh sách từ khóa
    function renderKeywordList(keywords, type) {
        if (!keywords || keywords.length === 0) {
            return '<div class="no-keywords">Không có dữ liệu</div>';
        }

        return keywords.map(item => `
        <div class="keyword-item ${type === 'compound' ? 'compound-word' : 'single-word'}">
            <span class="keyword-text">${item[0]}</span>
            <span class="keyword-count">${item[1]}</span>
        </div>
    `).join('');
    }

    function displayResults(data) {
        window.currentData = data;
        selectedTimeRange = "all";
        document.getElementById("time-filter-text").textContent = "Tất cả thời gian";

        clearResults();

        if (data.video_info) {
            displayVideoInfo(data.video_info);
        }
        if (data.keyword_stats) {
            displayKeywordStats(data.keyword_stats);
        }
        if (data.keyword_stats) {
            const conclusions = generateConclusions(data.keyword_stats);
            displayConclusions(conclusions);
            displayKeywordStats(data.keyword_stats);
        }

        const columns = [
            { id: "very-positive", name: "Rất tích cực", icon: "fa-grin-stars", color: "#2E7D32" },
            { id: "positive", name: "Tích cực", icon: "fa-smile", color: "var(--positive-color)" },
            { id: "neutral", name: "Trung lập", icon: "fa-meh", color: "var(--neutral-color)" },
            { id: "negative", name: "Tiêu cực", icon: "fa-frown", color: "var(--negative-color)" },
            { id: "very-negative", name: "Rất tiêu cực", icon: "fa-angry", color: "#C62828" }
        ];

        columns.forEach(col => {
            const count = data.stats[col.name];
            const container = document.getElementById(`${col.id}-comments`);

            if (container) {
                container.innerHTML = `
                <div class="comment-header">
                    <span><i class="fas ${col.icon}"></i> ${col.name} (${count} bình luận)</span>
                    <button class="toggle-btn" onclick="toggleComments('${col.id}')">Hiển thị</button>
                </div>
                <div id="${col.id}-comments-content" class="comment-content"></div>
            `;
            }
        });

        applyTimeFilter();
    }

    async function analyzeComments() {
        const videoUrl = youtubeUrlInput.value.trim();
        if (!videoUrl) {
            showNotification("Vui lòng nhập URL video YouTube!", false);
            return;
        }

        try {
            analyzeButton.disabled = true;
            analyzeButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang xử lý...';

            const response = await fetch("/analyze", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ video_url: videoUrl })
            });

            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Lỗi không xác định");
            if (data.results.length === 0) throw new Error("Không tìm thấy bình luận nào");

            displayResults(data);
            showNotification(`Phân tích thành công ${data.total_comments} bình luận!`, true);
        } catch (error) {
            showNotification(error.message, false);
            clearResults();
            console.error("Lỗi khi phân tích:", error);
        } finally {
            analyzeButton.disabled = false;
            analyzeButton.innerHTML = '<i class="fas fa-chart-bar"></i> Phân Tích';
        }
    }

    analyzeButton.addEventListener("click", analyzeComments);
    youtubeUrlInput.addEventListener("keypress", (e) => {
        if (e.key === "Enter") analyzeComments();
    });
});

function toggleComments(type) {
    const content = document.getElementById(`${type}-comments-content`);
    const btn = document.querySelector(`#${type}-comments .toggle-btn`);

    if (content && btn) {
        content.classList.toggle("show");
        btn.textContent = content.classList.contains("show") ? "Ẩn" : "Hiển thị";
    }
}

function exportChart() {
    const chartCanvas = document.getElementById('sentimentChart');
    if (!chartCanvas) {
        alert("Không tìm thấy biểu đồ để xuất!");
        return;
    }

    const link = document.createElement('a');
    link.download = 'thong-ke-cam-xuc-youtube.png';
    link.href = chartCanvas.toDataURL('image/png');
    link.click();
}

function exportToExcel() {
    console.log("Export to Excel clicked for YouTube");

    if (!window.currentData) {
        alert("Không có dữ liệu để xuất! Hãy phân tích trước khi xuất.");
        return;
    }

    try {
        // Tạo workbook mới
        const wb = XLSX.utils.book_new();

        // 1. Sheet thông tin video
        const videoInfoSheet = createVideoInfoSheet(window.currentData.video_info);
        XLSX.utils.book_append_sheet(wb, videoInfoSheet, "Thông tin video");

        // 2. Sheet thống kê
        const statsSheet = createStatsSheet(window.currentData.stats);
        XLSX.utils.book_append_sheet(wb, statsSheet, "Thống kê");

        // 3. Sheet từ khóa
        if (window.currentData.keyword_stats) {
            const keywordsSheet = createKeywordsSheet(window.currentData.keyword_stats);
            XLSX.utils.book_append_sheet(wb, keywordsSheet, "Từ khóa");
        }

        // 4. Sheet bình luận
        const commentsSheet = createCommentsSheet(window.currentData.results);
        XLSX.utils.book_append_sheet(wb, commentsSheet, "Bình luận");

        // 5. Sheet hình ảnh
        const imageSheet = createImageSheet();
        XLSX.utils.book_append_sheet(wb, imageSheet, "Hình ảnh");

        // Xuất file
        const fileName = `phan-tich-youtube-${new Date().toISOString().slice(0, 10)}.xlsx`;
        XLSX.writeFile(wb, fileName);

        alert("Xuất file Excel thành công!");
    } catch (error) {
        console.error("Lỗi khi xuất Excel:", error);
        alert("Lỗi khi xuất file Excel: " + error.message);
    }
}

function createVideoInfoSheet(videoInfo) {
    const data = [
        ["THÔNG TIN VIDEO YOUTUBE"],
        [""],
        ["Tiêu đề", (videoInfo && videoInfo.title) ? videoInfo.title : "Không có"],
        ["Kênh", (videoInfo && videoInfo.channel) ? videoInfo.channel : "Không có"],
        ["Lượt xem", (videoInfo && videoInfo.view_count) ? videoInfo.view_count : 0],
        ["Lượt thích", (videoInfo && videoInfo.like_count) ? videoInfo.like_count : 0],
        ["Số bình luận", (videoInfo && videoInfo.comment_count) ? videoInfo.comment_count : 0],
        ["Ngày đăng", videoInfo ? formatDate(videoInfo.published_at) : "Không có"],
        ["URL", (document.getElementById('youtube-url') && document.getElementById('youtube-url').value) ? document.getElementById('youtube-url').value : "Không có"]
    ];

    return XLSX.utils.aoa_to_sheet(data);
}

function createStatsSheet(stats) {
    const total = stats.total_comments || 0;
    const veryPositivePercent = total > 0 ? ((stats['Rất tích cực'] / total) * 100).toFixed(1) : 0;
    const positivePercent = total > 0 ? ((stats['Tích cực'] / total) * 100).toFixed(1) : 0;
    const neutralPercent = total > 0 ? ((stats['Trung lập'] / total) * 100).toFixed(1) : 0;
    const negativePercent = total > 0 ? ((stats['Tiêu cực'] / total) * 100).toFixed(1) : 0;
    const veryNegativePercent = total > 0 ? ((stats['Rất tiêu cực'] / total) * 100).toFixed(1) : 0;

    const data = [
        ["THỐNG KÊ CẢM XÚC"],
        [],
        ["Loại cảm xúc", "Số lượng", "Tỷ lệ", "Từ tích cực", "Từ tiêu cực"],
        ["Rất tích cực", stats['Rất tích cực'] || 0, `${veryPositivePercent}%`, stats.total_positive_words || 0, "-"],
        ["Tích cực", stats['Tích cực'] || 0, `${positivePercent}%`, stats.total_positive_words || 0, "-"],
        ["Trung lập", stats['Trung lập'] || 0, `${neutralPercent}%`, "-", "-"],
        ["Tiêu cực", stats['Tiêu cực'] || 0, `${negativePercent}%`, "-", stats.total_negative_words || 0],
        ["Rất tiêu cực", stats['Rất tiêu cực'] || 0, `${veryNegativePercent}%`, "-", stats.total_negative_words || 0],
        [],
        ["Tổng số", total, "100%", stats.total_positive_words || 0, stats.total_negative_words || 0]
    ];

    return XLSX.utils.aoa_to_sheet(data);
}

function createKeywordsSheet(keywordStats) {
    const data = [
        ["TỪ KHÓA XUẤT HIỆN NHIỀU NHẤT"],
        [],
        ["TỪ TÍCH CỰC", "", "TỪ TIÊU CỰC", ""],
        ["Từ đơn", "Số lần", "Từ đơn", "Số lần"]
    ];

    // Lấy số lượng lớn nhất giữa tích cực và tiêu cực
    const maxLength = Math.max(
        (keywordStats.positive_single_words || []).length,
        (keywordStats.negative_single_words || []).length,
        (keywordStats.positive_compound_words || []).length,
        (keywordStats.negative_compound_words || []).length
    );

    // Thêm từ đơn
    for (let i = 0; i < maxLength; i++) {
        const positiveSingle = (keywordStats.positive_single_words || [])[i] || ["", ""];
        const negativeSingle = (keywordStats.negative_single_words || [])[i] || ["", ""];

        data.push([
            positiveSingle[0], positiveSingle[1],
            negativeSingle[0], negativeSingle[1]
        ]);
    }

    // Thêm tiêu đề cho từ ghép
    data.push([], ["Từ ghép", "Số lần", "Từ ghép", "Số lần"]);

    // Thêm từ ghép
    for (let i = 0; i < maxLength; i++) {
        const positiveCompound = (keywordStats.positive_compound_words || [])[i] || ["", ""];
        const negativeCompound = (keywordStats.negative_compound_words || [])[i] || ["", ""];

        data.push([
            positiveCompound[0], positiveCompound[1],
            negativeCompound[0], negativeCompound[1]
        ]);
    }

    return XLSX.utils.aoa_to_sheet(data);
}

function createCommentsSheet(results) {
    const data = [
        ["DANH SÁCH BÌNH LUẬN"],
        [],
        ["Nội dung", "Cảm xúc", "Từ tích cực", "Từ tiêu cực", "Thời gian"]
    ];

    results.forEach(item => {
        data.push([
            item.comment || "",
            item.sentiment || "",
            item.positive_words || 0,
            item.negative_words || 0,
            formatDate(item.published_at) || "Không có"
        ]);
    });

    return XLSX.utils.aoa_to_sheet(data);
}

function createImageSheet() {
    // Lấy hình ảnh biểu đồ
    const chartCanvas = document.getElementById('sentimentChart');
    let chartImageUrl = "";

    if (chartCanvas) {
        chartImageUrl = chartCanvas.toDataURL('image/png');
    }

    const data = [
        ["HÌNH ẢNH BIỂU ĐỒ THỐNG KÊ"],
        [],
        ["Biểu đồ cảm xúc:", "Xem hình ảnh đính kèm hoặc liên kết bên dưới"],
        ["Liên kết hình ảnh:", chartImageUrl]
    ];

    return XLSX.utils.aoa_to_sheet(data);
}

function formatDate(dateString) {
    if (!dateString) return "Không có ngày";
    try {
        const date = new Date(dateString);
        if (isNaN(date.getTime())) return dateString;
        return date.toLocaleDateString("vi-VN", {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch (e) {
        return dateString;
    }
}

function calculateStats(results) {
    const stats = {
        "total_comments": results.length,
        "Rất tích cực": 0,
        "Tích cực": 0,
        "Trung lập": 0,
        "Tiêu cực": 0,
        "Rất tiêu cực": 0,
        "total_positive_words": 0,
        "total_negative_words": 0
    };

    for (const item of results) {
        stats[item.sentiment]++;
        stats["total_positive_words"] += item.positive_words;
        stats["total_negative_words"] += item.negative_words;
    }

    return stats;
}

// Thêm vào global scope
window.exportToExcel = exportToExcel;
window.toggleComments = toggleComments;
window.exportChart = exportChart;