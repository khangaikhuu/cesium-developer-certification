from django.db import connection
from django.shortcuts import render


def home(request):
    db_ok = True
    try:
        connection.ensure_connection()
    except Exception:
        db_ok = False
    return render(request, "core/home.html", {"db_ok": db_ok})
