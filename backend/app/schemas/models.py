from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=8000)
    conversation_id: Optional[str] = None
    attached_file_id: Optional[str] = None


class DatasetChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=4000)


class DatasetChatRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)
    dataset_name: str = Field(..., min_length=1, max_length=255)
    dataset_context: str = Field(..., min_length=1, max_length=18000)
    history: list[DatasetChatMessage] = Field(default_factory=list, max_length=8)


class ResearchRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=1000)
    max_sources: int = Field(default=6, ge=1, le=10)


class ActionDecisionRequest(BaseModel):
    decision_notes: Optional[str] = Field(default=None, max_length=2000)
    approved_by: str = Field(default="Operations Manager", min_length=1, max_length=100)


class ActionOutcomeRequest(BaseModel):
    outcome_status: Literal["completed", "partially_completed", "failed"]
    outcome_notes: str = Field(..., min_length=2, max_length=2000)
    completed_by: str = Field(default="Operations Manager", min_length=1, max_length=100)


class ImportPreviewRequest(BaseModel):
    file_id: str
    target_table: Optional[str] = None
    column_mapping: Optional[dict[str, str]] = None


class ImportConfirmRequest(BaseModel):
    file_id: str
    target_table: str
    column_mapping: dict[str, str]


class ReconciliationDecisionRequest(BaseModel):
    invoice_id: str
    notes: Optional[str] = None
    confirmed_by: str = "Finance Controller"


class ProviderSettingsUpdate(BaseModel):
    primary_provider: Optional[str] = None
    fallback_provider: Optional[str] = None
    enable_fallback: Optional[bool] = None
    groq_model: Optional[str] = None
    openrouter_model: Optional[str] = None


class SentinelAlertStatusUpdate(BaseModel):
    status: Literal["open", "acknowledged", "resolved", "dismissed"]


class ApiResponse(BaseModel):
    success: bool = True
    data: Any = None
    message: Optional[str] = None
    meta: dict[str, Any] = Field(default_factory=dict)
