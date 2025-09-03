window.currentData = null;

document.addEventListener("DOMContentLoaded", () => {
            const analyzeButton = document.getElementById("analyze-button");
            const placeUrlInput = document.getElementById("place-url");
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

            function parseGoogleMapsDate(timeAgo) {
                try {
                    if (!timeAgo) return null;

                    const now = new Date();
                    let itemDate;

                    if (timeAgo.includes("giờ") || timeAgo.includes("phút") || timeAgo.includes("giây")) {
                        // Xử lý trường hợp "1 giờ trước", "30 phút trước", "vài giây trước"
                        return now; // Coi như là hôm nay
                    } else if (timeAgo.includes("ngày")) {
                        const days = parseInt(timeAgo.split(" ")[0]);
                        itemDate = new Date();
                        itemDate.setDate(itemDate.getDate() - days);
                    } else if (timeAgo.includes("tuần")) {
                        const weeks = parseInt(timeAgo.split(" ")[0]);
                        itemDate = new Date();
                        itemDate.setDate(itemDate.getDate() - weeks * 7);
                    } else if (timeAgo.includes("tháng")) {
                        const months = parseInt(timeAgo.split(" ")[0]);
                        itemDate = new Date();
                        itemDate.setMonth(itemDate.getMonth() - months);
                    } else if (timeAgo.includes("năm")) {
                        const years = parseInt(timeAgo.split(" ")[0]);
                        itemDate = new Date();
                        itemDate.setFullYear(itemDate.getFullYear() - years);
                    } else {
                        // Xử lý ngày cụ thể (ví dụ: "15 tháng 3, 2023")
                        const dateParts = timeAgo.split(" ");
                        const day = parseInt(dateParts[0]);
                        const month = dateParts[1] + " " + dateParts[2]; // "tháng 3"
                        const year = parseInt(dateParts[3] ? dateParts[3].replace(',', '') : new Date().getFullYear());

                        const monthMap = {
                            "tháng 1": 0,
                            "tháng 2": 1,
                            "tháng 3": 2,
                            "tháng 4": 3,
                            "tháng 5": 4,
                            "tháng 6": 5,
                            "tháng 7": 6,
                            "tháng 8": 7,
                            "tháng 9": 8,
                            "tháng 10": 9,
                            "tháng 11": 10,
                            "tháng 12": 11
                        };

                        itemDate = new Date(year, monthMap[month], day);
                    }

                    return itemDate;
                } catch (e) {
                    console.error("Lỗi khi phân tích ngày:", e);
                    return null;
                }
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

                    const itemDate = parseGoogleMapsDate(item.published_at);
                    if (!itemDate) return false;

                    return itemDate >= startDate;
                });
            }

            function displayFilteredResults(results, stats) {
                // Xóa toàn bộ nội dung cũ
                ['very-positive', 'positive', 'neutral', 'negative', 'very-negative'].forEach(type => {
                    const content = document.getElementById(`${type}-reviews-content`);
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
                    const container = document.getElementById(`${col.id}-reviews`);
                    if (container) {
                        container.querySelector('.comment-header').innerHTML = `
                <span><i class="fas ${col.icon}"></i> ${col.name} (${count} đánh giá)</span>
                <button class="toggle-btn" onclick="toggleReviews('${col.id}')">Hiển thị</button>
            `;
                    }
                });

                // Hiển thị kết quả đã lọc
                results.forEach(item => {
                    const element = createReviewElement(
                        item.review,
                        item.sentiment,
                        item.positive_words,
                        item.negative_words,
                        item.published_at
                    );

                    let containerId;
                    switch (item.sentiment) {
                        case "Rất tích cực":
                            containerId = "very-positive-reviews-content";
                            break;
                        case "Tích cực":
                            containerId = "positive-reviews-content";
                            break;
                        case "Trung lập":
                            containerId = "neutral-reviews-content";
                            break;
                        case "Tiêu cực":
                            containerId = "negative-reviews-content";
                            break;
                        case "Rất tiêu cực":
                            containerId = "very-negative-reviews-content";
                            break;
                        default:
                            containerId = "neutral-reviews-content";
                    }

                    const container = document.getElementById(containerId);
                    if (container) {
                        container.appendChild(element);
                    }
                });

                displayStats(stats, selectedTimeRange);
            }

            function clearResults() {
                const columns = ["very-positive", "positive", "neutral", "negative", "very-negative"];
                columns.forEach(col => {
                    const container = document.getElementById(`${col.id}-reviews`);
                    if (container) container.innerHTML = "";
                });

                const statsContainer = document.getElementById("stats-container");
                if (statsContainer) statsContainer.innerHTML = "";

                const placeInfoContainer = document.getElementById("place-info-container");
                if (placeInfoContainer) placeInfoContainer.innerHTML = "";
            }


            function createReviewElement(review, sentiment, positive, negative, publishedAt) {
                const li = document.createElement("div");
                li.className = "comment-item";

                const formattedDate = formatDate(publishedAt);

                li.innerHTML = `
            <div class="comment-text">${review}</div>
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

                // Giữ nguyên định dạng ngày từ Google Maps
                return dateString;
            }

            function calculateStats(results) {
                const stats = {
                    "total_reviews": results.length,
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

            function displayPlaceInfo(placeInfo) {
                const placeContainer = document.getElementById("place-info-container");
                if (!placeInfo || !placeContainer) return;

                placeContainer.innerHTML = `
            <div class="place-info-card">
                <h3>${placeInfo.name}</h3>
                <div class="place-rating">
                    <span class="rating-value">${placeInfo.rating}</span>
                    <span class="rating-stars">${'★'.repeat(Math.floor(Number(placeInfo.rating)))}${'☆'.repeat(5 - Math.floor(Number(placeInfo.rating)))}</span>
                    <span class="review-count">${placeInfo.review_count} đánh giá</span>
                </div>
                <div class="place-details">
                    ${placeInfo.address ? `<p><i class="fas fa-map-marker-alt"></i> ${placeInfo.address}</p>` : ''}
                    ${placeInfo.phone ? `<p><i class="fas fa-phone"></i> ${placeInfo.phone}</p>` : ''}
                    ${placeInfo.website ? `<p><i class="fas fa-globe"></i> <a href="${placeInfo.website}" target="_blank">Website</a></p>` : ''}
                </div>
            </div>
        `;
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
                if (data.place_info) {
                    displayPlaceInfo(data.place_info);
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
                    const container = document.getElementById(`${col.id}-reviews`);

                    if (container) {
                        container.innerHTML = `
                        <div class="comment-header">
                        <span><i class="fas ${col.icon}"></i> ${col.name} (${count} đánh giá)</span>
                        <button class="toggle-btn" onclick="toggleReviews('${col.id}')">Hiển thị</button>
                        </div>
                        <div id="${col.id}-reviews-content" class="comment-content"></div>
                        `;
                    }
                });

                applyTimeFilter();
            }

            async function analyzeReviews() {
                const placeUrl = placeUrlInput.value.trim();
                if (!placeUrl) {
                    showNotification("Vui lòng nhập URL địa điểm Google Maps!", false);
                    return;
                }

                try {
                    analyzeButton.disabled = true;
                    analyzeButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang xử lý...';

                    const response = await fetch("/analyze-maps", {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            "Accept": "application/json"
                        },
                        body: JSON.stringify({ place_url: placeUrl })
                    });

                    const data = await response.json();

                    if (!response.ok) {
                        throw new Error(data.error || "Request failed with status " + response.status);
                    }

                    displayResults(data);
                    showNotification(`Phân tích thành công ${data.total_reviews} đánh giá!`, true);

                } catch (error) {
                    console.error("Lỗi khi phân tích:", error);
                    showNotification(error.message, false);
                    clearResults();
                } finally {
                    analyzeButton.disabled = false;
                    analyzeButton.innerHTML = '<i class="fas fa-chart-bar"></i> Phân Tích';
                }
            }

            analyzeButton.addEventListener("click", analyzeReviews);
            placeUrlInput.addEventListener("keypress", (e) => {
                if (e.key === "Enter") analyzeReviews();
            });
        });

        function toggleReviews(type) {
    const content = document.getElementById(`${type}-reviews-content`);
    const btn = document.querySelector(`#${type}-reviews .toggle-btn`);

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
    link.download = 'thong-ke-cam-xuc-maps.png';
    link.href = chartCanvas.toDataURL('image/png');
    link.click();
}

function exportToExcel() {
    console.log("Export to Excel clicked for Google Maps");

    if (!window.currentData) {
        alert("Không có dữ liệu để xuất! Hãy phân tích trước khi xuất.");
        return;
    }

    try {
        // Tạo workbook mới
        const wb = XLSX.utils.book_new();
        
        // 1. Sheet thông tin địa điểm
        const placeInfoSheet = createPlaceInfoSheet(window.currentData.place_info);
        XLSX.utils.book_append_sheet(wb, placeInfoSheet, "Thông tin địa điểm");
        
        // 2. Sheet thống kê
        const statsSheet = createStatsSheet(window.currentData.stats || calculateStats(window.currentData.results));
        XLSX.utils.book_append_sheet(wb, statsSheet, "Thống kê");
        
        // 3. Sheet từ khóa
        if (window.currentData.keyword_stats) {
            const keywordsSheet = createKeywordsSheet(window.currentData.keyword_stats);
            XLSX.utils.book_append_sheet(wb, keywordsSheet, "Từ khóa");
        }
        
        // 4. Sheet đánh giá
        const reviewsSheet = createReviewsSheet(window.currentData.results);
        XLSX.utils.book_append_sheet(wb, reviewsSheet, "Đánh giá");
        
        // 5. Sheet hình ảnh (chứa liên kết đến hình ảnh biểu đồ)
        const imageSheet = createImageSheet();
        XLSX.utils.book_append_sheet(wb, imageSheet, "Hình ảnh");
        
        // Xuất file
        const fileName = `phan-tich-google-maps-${new Date().toISOString().slice(0, 10)}.xlsx`;
        XLSX.writeFile(wb, fileName);
        
        alert("Xuất file Excel thành công!");
    } catch (error) {
        console.error("Lỗi khi xuất Excel:", error);
        alert("Lỗi khi xuất file Excel: " + error.message);
    }
}

function createPlaceInfoSheet(placeInfo) {
    const data = [
        ["THÔNG TIN ĐỊA ĐIỂM GOOGLE MAPS"],
        [],
        ["Tên địa điểm", placeInfo?.name || "Không có"],
        ["Địa chỉ", placeInfo?.address || "Không có"],
        ["Số điện thoại", placeInfo?.phone || "Không có"],
        ["Website", placeInfo?.website || "Không có"],
        ["Đánh giá", placeInfo?.rating || "Không có"],
        ["Số đánh giá", placeInfo?.review_count || 0],
        ["URL", document.getElementById('place-url')?.value || "Không có"]
    ];
    
    return XLSX.utils.aoa_to_sheet(data);
}

function createStatsSheet(stats) {
    const total = stats.total_comments || stats.total_reviews || 0;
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

function createReviewsSheet(results) {
    const data = [
        ["DANH SÁCH ĐÁNH GIÁ"],
        [],
        ["Nội dung", "Cảm xúc", "Từ tích cực", "Từ tiêu cực", "Thời gian"]
    ];
    
    results.forEach(item => {
        data.push([
            item.review || "",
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
window.toggleReviews = toggleReviews;
window.exportChart = exportChart;