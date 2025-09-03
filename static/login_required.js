document.addEventListener('DOMContentLoaded', function() {
    const protectedButtons = document.querySelectorAll('.protected-action');

    protectedButtons.forEach(button => {
        button.addEventListener('click', function(e) {
            const isLoggedIn = document.body.dataset.isLoggedIn === 'true';

            if (!isLoggedIn) {
                e.preventDefault();
                const targetUrl = this.dataset.target || '/';
                const confirmLogin = confirm('Bạn cần đăng nhập để sử dụng tính năng này.\n\nBấm OK để chuyển đến trang đăng nhập, hoặc Cancel để ở lại trang hiện tại.');
                if (confirmLogin) {
                    window.location.href = `/login?next=${encodeURIComponent(targetUrl)}`;
                }
            }
        });
    });
});

function checkAuthBeforeRequest() {
    const isLoggedIn = document.body.dataset.isLoggedIn === 'true';

    if (!isLoggedIn) {
        alert('Vui lòng đăng nhập để tiếp tục sử dụng tính năng này.\n\nSau khi đăng nhập, bạn sẽ được chuyển về trang này tự động.');
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
        return false;
    }
    return true;
}