/* Indexed CRM — empty template (no client data, safe for a public repo).
 * Real starting data lives in data/starting-data.json (git-ignored): Settings → Import JSON, once.
 */
window.SEED = {
  "version": 1,
  "settings": {
    "goalYear": 2027,
    "goal": 1000000,
    "currency": "USD",
    "stages": [
      {
        "id": 1,
        "name": "Identified",
        "prob": 0.05
      },
      {
        "id": 2,
        "name": "Contacted",
        "prob": 0.1
      },
      {
        "id": 3,
        "name": "Discovery done",
        "prob": 0.25
      },
      {
        "id": 4,
        "name": "Proposal sent",
        "prob": 0.5
      },
      {
        "id": 5,
        "name": "Verbal / negotiating",
        "prob": 0.75
      },
      {
        "id": 6,
        "name": "Won",
        "prob": 1
      },
      {
        "id": 7,
        "name": "Lost",
        "prob": 0
      }
    ],
    "dealTypes": [
      "New",
      "Renewal",
      "Upsell",
      "Project"
    ],
    "channels": [
      "Upwork",
      "Cold email",
      "Cold LinkedIn",
      "Paid ads",
      "Content / inbound",
      "Referral / partner",
      "Anjan network",
      "Existing account"
    ],
    "sourcers": [
      "Anjan",
      "Anirban",
      "Karan",
      "Ria"
    ],
    "lossReasons": [
      "Price",
      "Timing / budget",
      "Went with competitor",
      "In-housed",
      "No response",
      "Poor fit",
      "Churned"
    ],
    "staleDays": 14,
    "renewalRadarDays": 90,
    "bonus": {
      "person": "",
      "annualVariable": 0,
      "retention": {
        "weight": 0.5,
        "floor": 0.6,
        "cap": 1,
        "openingDate": "2026-12-01"
      },
      "newBusiness": {
        "basis": "signed",
        "creditSourcer": "all",
        "slabs": [
          {
            "from": 0,
            "to": null,
            "rate": 0
          }
        ]
      }
    }
  },
  "openingBook": [],
  "fpa": {
    "syncedAt": "",
    "source": "Not loaded",
    "rows": []
  },
  "accounts": [],
  "contacts": [],
  "deals": [],
  "activities": [],
  "inputs": {
    "channels": [
      {
        "key": "cold_email",
        "name": "Cold email",
        "metrics": [
          "Sent",
          "Replies",
          "Positive replies",
          "Meetings"
        ],
        "source": "TBD — outbound inboxes",
        "automated": false
      },
      {
        "key": "linkedin",
        "name": "LinkedIn outreach",
        "metrics": [
          "DMs sent",
          "Replies",
          "Meetings"
        ],
        "source": "TBD",
        "automated": false
      },
      {
        "key": "upwork",
        "name": "Upwork",
        "metrics": [
          "Bids",
          "Replies",
          "Interviews",
          "Hires"
        ],
        "source": "TBD — Upwork tracker",
        "automated": false
      },
      {
        "key": "paid",
        "name": "Paid ads",
        "metrics": [
          "Spend",
          "Leads",
          "Meetings"
        ],
        "source": "TBD",
        "automated": false
      },
      {
        "key": "content",
        "name": "Content / inbound",
        "metrics": [
          "Posts",
          "Impressions",
          "Inbound leads"
        ],
        "source": "TBD",
        "automated": false
      },
      {
        "key": "referral",
        "name": "Referrals / partners",
        "metrics": [
          "Conversations",
          "Positive responses"
        ],
        "source": "TBD",
        "automated": false
      },
      {
        "key": "network",
        "name": "Anjan network",
        "metrics": [
          "Conversations",
          "Meetings"
        ],
        "source": "TBD",
        "automated": false
      }
    ],
    "weeks": []
  },
  "audit": []
};
