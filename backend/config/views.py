from django.conf import settings
from django.http import FileResponse, HttpResponse


def dashboard(request):
    """Serve the built React dashboard (created by `npm run build`)."""
    # Sent as a plain file: the bundled JavaScript is not a Django template.
    page = settings.BASE_DIR.parent / "dist" / "index.html"
    if not page.exists():
        return HttpResponse("Dashboard not built yet. Run: npm run build", status=503)
    return FileResponse(page.open("rb"), content_type="text/html; charset=utf-8")
