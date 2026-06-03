# TxRelay Pro Python SDK

## Installation

```bash
pip install txrelay
```

## Quick Start

```python
import asyncio
from txrelay import TxRelayClient, Tier

async def main():
    # Register
    key = await TxRelayClient.register("myuser", "me@example.com")

    # Use client
    async with TxRelayClient(key.key) as client:
        # Check usage
        usage = await client.get_usage()
        print(f"Today: {usage.total_tx}, Remaining: {usage.today_remaining}")

        # Submit a transaction
        result = await client.relay_transaction(
            chain="ethereum",
            to="0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
            data="0x",
            mev_protect=True,
        )
        print(f"TxHash: {result.tx_hash}")

        # View plans
        plans = await client.get_plans()
        for p in plans:
            print(f"{p.name}: ${p.price['monthly']}/mo")

asyncio.run(main())
```

## Sync Usage

```python
from txrelay import TxRelaySyncClient

client = TxRelaySyncClient("txr_your_key")
usage = client.get_usage()
result = client.relay_transaction("ethereum", "0x...", "0x", mev_protect=True)
```
