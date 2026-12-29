"""Student AI Cyber Safety Chatbot API route."""

from fastapi import APIRouter

from app.models.schemas import ChatRequest, ChatResponse
from app.services.chatbot_service import answer_chat_question

router = APIRouter(tags=["AI Cyber Safety Chatbot"])


@router.post(
    "/chat",
    response_model=ChatResponse,
    summary="Ask the CyberShield AI student cyber safety chatbot",
)
async def chat_endpoint(payload: ChatRequest) -> ChatResponse:
    """Answer cybersecurity questions for students with Gemini or rule-based fallback."""
    return await answer_chat_question(
        payload.message,
        history=payload.history,
        language_hint=payload.language_hint,
    )
