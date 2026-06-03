"""TxRelay Pro – Async & Sync HTTP Client."""

from typing import Optional, List
import httpx
from .models import (
    RelayRequest, RelayResponse, BundleRequest,
    ApiKey, UsageStats, ChainInfo, PlanInfo,
    Tier, RelayHints,
)


class TxRelayClient:
    """Async client for the TxRelay Pro API."""

    def __init__(
        self,
        api_key: str,
        base_url: str = "http://localhost:3000/api/v1",
        timeout: float = 30.0,
    ):
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self._client = httpx.AsyncClient(
            timeout=timeout,
            headers={"Authorization": f"Bearer {api_key}"},
        )

    async def close(self):
        await self._client.aclose()

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        await self.close()

    # === Relay ===

    async def relay_transaction(
        self,
        chain: str,
        to: str,
        data: str,
        value: str = "0",
        mev_protect: bool = False,
        fast: bool = False,
        flashbots: bool = False,
    ) -> RelayResponse:
        """Submit a single transaction for relay."""
        hints = RelayHints(
            mevProtect=mev_protect,
            fastMode=fast,
            flashbots=flashbots,
        )
        req = RelayRequest(chain=chain, to=to, data=data, value=value, hints=hints)

        r = await self._client.post(
            f"{self.base_url}/relay",
            json=req.model_dump(by_alias=True, exclude_none=True),
        )
        r.raise_for_status()
        return RelayResponse(**r.json())

    async def relay_bundle(
        self,
        chain: str,
        transactions: List[dict],
    ) -> RelayResponse:
        """Submit a transaction bundle for atomic execution."""
        txs = [RelayRequest(**tx) for tx in transactions]
        bundle = BundleRequest(chain=chain, transactions=txs)

        r = await self._client.post(
            f"{self.base_url}/relay/bundle",
            json=bundle.model_dump(by_alias=True, exclude_none=True),
        )
        r.raise_for_status()
        return RelayResponse(**r.json())

    async def simulate(
        self,
        chain: str,
        to: str,
        data: str,
        value: str = "0",
    ) -> dict:
        """Simulate a transaction to estimate gas and check MEV risks."""
        r = await self._client.post(
            f"{self.base_url}/relay/simulate",
            json={"chain": chain, "to": to, "data": data, "value": value},
        )
        r.raise_for_status()
        return r.json()

    async def get_supported_chains(self) -> List[ChainInfo]:
        """Get chains available for your tier."""
        r = await self._client.get(f"{self.base_url}/relay/chains")
        r.raise_for_status()
        data = r.json()
        return [ChainInfo(**c) for c in data.get("chains", [])]

    async def get_tx_status(self, tx_hash: str) -> dict:
        """Check transaction status."""
        r = await self._client.get(f"{self.base_url}/relay/status/{tx_hash}")
        r.raise_for_status()
        return r.json()

    async def get_tx_history(self, limit: int = 50) -> dict:
        """Get transaction history."""
        r = await self._client.get(f"{self.base_url}/relay/history?limit={limit}")
        r.raise_for_status()
        return r.json()

    # === Auth ===

    @staticmethod
    async def register(
        user_id: str,
        email: str,
        tier: Tier = Tier.FREE,
        base_url: str = "http://localhost:3000/api/v1",
    ) -> ApiKey:
        """Register a new user and get an API key."""
        async with httpx.AsyncClient() as client:
            r = await client.post(
                f"{base_url}/auth/register",
                json={"userId": user_id, "email": email, "tier": tier.value},
            )
            r.raise_for_status()
            data = r.json()
            return ApiKey(**data["apiKey"])

    async def get_usage(self) -> UsageStats:
        """Get current usage statistics."""
        r = await self._client.get(f"{self.base_url}/auth/usage")
        r.raise_for_status()
        return UsageStats(**r.json())

    # === Billing ===

    async def get_plans(self) -> List[PlanInfo]:
        """Get all available pricing plans."""
        r = await self._client.get(f"{self.base_url}/billing/plans")
        r.raise_for_status()
        data = r.json()
        return [PlanInfo(**p) for p in data.get("plans", [])]

    async def upgrade_tier(self, tier: Tier) -> dict:
        """Upgrade to a higher tier."""
        r = await self._client.post(
            f"{self.base_url}/billing/upgrade",
            json={"tier": tier.value},
        )
        r.raise_for_status()
        return r.json()


class TxRelaySyncClient:
    """Synchronous client for the TxRelay Pro API."""

    def __init__(self, api_key: str, base_url: str = "http://localhost:3000/api/v1"):
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")

    def _headers(self) -> dict:
        return {"Authorization": f"Bearer {self.api_key}"}

    def relay_transaction(
        self, chain: str, to: str, data: str,
        value: str = "0", mev_protect: bool = False,
    ) -> RelayResponse:
        hints = RelayHints(mevProtect=mev_protect)
        req = RelayRequest(chain=chain, to=to, data=data, value=value, hints=hints)
        r = httpx.post(
            f"{self.base_url}/relay",
            json=req.model_dump(by_alias=True, exclude_none=True),
            headers=self._headers(),
        )
        r.raise_for_status()
        return RelayResponse(**r.json())

    def get_usage(self) -> UsageStats:
        r = httpx.get(f"{self.base_url}/auth/usage", headers=self._headers())
        r.raise_for_status()
        return UsageStats(**r.json())

    def get_plans(self) -> List[PlanInfo]:
        r = httpx.get(f"{self.base_url}/billing/plans")
        r.raise_for_status()
        return [PlanInfo(**p) for p in r.json().get("plans", [])]

    @staticmethod
    def register(user_id: str, email: str, tier: Tier = Tier.FREE,
                 base_url: str = "http://localhost:3000/api/v1") -> ApiKey:
        r = httpx.post(
            f"{base_url}/auth/register",
            json={"userId": user_id, "email": email, "tier": tier.value},
        )
        r.raise_for_status()
        return ApiKey(**r.json()["apiKey"])
