// 서버 주소 설정.
// 웹(브라우저)에서는 화면과 서버가 같은 주소라서 비워둔다.
// 모바일 앱으로 빌드할 때는 app/scripts/prepare-web.mjs 가 이 파일을 Railway 서버 주소로 덮어쓴다.
window.CHEWROCK_API_BASE = ''
window.apiUrl = function (path) { return (window.CHEWROCK_API_BASE || '') + path }
