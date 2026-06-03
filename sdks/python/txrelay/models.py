"""TxRelay Pro – Data models."""

from enum import Enum
from typing import Optional, List, Literal
from pydantic import BaseModel, Field


class Tier(str, Enum):
    FREE = "free"
    PRO = "pro"
    ENTERPRISE = "enterprise"


class RelayHints(BaseModel):
    calldata: Optional[bool] = None
    gas_price: Optional[bool] = Field(None, alias="gasPrice")
    mev_protect: Optional[bool] = Field(None, alias="mevProtect")
    fast_mode: Optional[bool] = Field(None, alias="fastMode")
    flashbots: Optional[bool] = None
    target_block: Optional[int] = Field(None, alias="targetBlock")
    tip: Optional[str] = None

    class Config:
        populate_by_name = True


class RelayRequest(BaseModel):
    chain: str
    to: str
    data: str
    value: Optional[str] = "0"
    gas_limit: Optional[str] = Field(None, alias="gasLimit")
    hints: Optional[RelayHints] = None

    class Config:
        populate_by_name = True


class RelayResponse(BaseModel):
    success: bool
    tx_hash: Optional[str] = Field(None, alias="txHash")
    bundle_hash: Optional[str] = Field(None, alias="bundleHash")
    error: Optional[str] = None
    relayed_via: Optional[Literal["public", "flashbots", "private"]] = Field(None, alias="relayedVia")
    gas_estimate: Optional[str] = Field(None, alias="gasEstimate")
    estimated_inclusion: Optional[int] = Field(None, alias="estimatedInclusion")
    fee: Optional[str] = None
    timestamp: int

    class Config:
        populate_by_name = True


class BundleRequest(BaseModel):
    chain: str
    transactions: List[RelayRequest]
    refund_address: Optional[str] = Field(None, alias="refundAddress")
    refund_percent: Optional[int] = Field(None, alias="refundPercent")

    class Config:
        populate_by_name = True


class ApiKey(BaseModel):
    id: str
    key: str
    tier: Tier
    user_id: str = Field(alias="userId")
    created_at: int = Field(alias="createdAt")

    class Config:
        populate_by_name = True


class UsageStats(BaseModel):
    tier: Tier
    total_tx: int = Field(alias="totalTx")
    successful_tx: int = Field(alias="successfulTx")
    failed_tx: int = Field(alias="failedTx")
    today_remaining: int = Field(alias="todayRemaining")

    class Config:
        populate_by_name = True


class ChainInfo(BaseModel):
    id: str
    chain_id: int = Field(alias="chainId")
    name: str
    currency: str

    class Config:
        populate_by_name = True


class PlanInfo(BaseModel):
    id: Tier
    name: str
    price: dict
    features: List[str]
    highlighted: bool
