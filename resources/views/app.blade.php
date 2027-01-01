<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" content="#13284a">
  <title>{{ config('app.name') }}</title>
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png">
  <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
  <link rel="stylesheet" href="/style.css?v=31">
</head>
<body>
  <div id="app"></div>
  <script type="application/json" id="data-wilayah">@json(\App\Support\Wilayah::untukPeramban())</script>
  <noscript>Aplikasi ini memerlukan JavaScript.</noscript>
  <script type="module" src="/js/main.js?v=31"></script>
  <script type="module" src="/js/pwa.js?v=31"></script>
</body>
</html>
