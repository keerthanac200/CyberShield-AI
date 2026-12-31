"""Version 1 API route modules for CyberShield AI."""

from fastapi import APIRouter

from app.api.routes import auth, chat, emergency, incident, message, reports, screenshot, url

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(auth.router)
api_v1_router.include_router(message.router)
api_v1_router.include_router(screenshot.router)
api_v1_router.include_router(emergency.router)
api_v1_router.include_router(incident.router)
api_v1_router.include_router(url.router)
api_v1_router.include_router(chat.router)
api_v1_router.include_router(reports.router)
