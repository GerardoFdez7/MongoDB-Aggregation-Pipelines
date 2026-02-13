// Total de transacciones y promedio por cliente
db.transactions.aggregate([
  { $unwind: "$transactions" },

  {
    $group: {
      _id: "$account_id",
      totalTransacciones: { $sum: 1 },
      promedioMonto: { $avg: "$transactions.amount" }
    }
  },

  {
    $lookup: {
      from: "customers",
      localField: "_id",
      foreignField: "accounts",
      as: "customer"
    }
  },

  { $unwind: "$customer" },

  {
    $project: {
      _id: 0,
      nombre: "$customer.name",
      ciudad: "$customer.address",
      totalTransacciones: 1,
      promedioMonto: { $round: ["$promedioMonto", 2] }
    }
  },

  { $sort: { totalTransacciones: -1 } }
])

// Clasificación por balance total
db.accounts.aggregate([
  {
    $group: {
      _id: "$account_id",
      totalLimit: { $sum: "$limit" }
    }
  },
  {
    $project: {
      categoria: {
        $switch: {
          branches: [
            { case: { $lt: ["$totalLimit", 5000] }, then: "Bajo" },
            {
              case: {
                $and: [
                  { $gte: ["$totalLimit", 5000] },
                  { $lte: ["$totalLimit", 20000] }
                ]
              },
              then: "Medio"
            }
          ],
          default: "Alto"
        }
      }
    }
  }
])


// Cliente con mayor balance por ciudad
db.accounts.aggregate([
  {
    $group: {
      _id: "$account_id",
      totalLimit: { $sum: "$limit" }
    }
  },
  {
    $lookup: {
      from: "customers",
      localField: "_id",
      foreignField: "accounts",
      as: "customer"
    }
  },
  { $unwind: "$customer" },

  { $sort: { totalLimit: -1 } },

  {
    $group: {
      _id: "$customer.address",
      nombre: { $first: "$customer.name" },
      totalLimit: { $first: "$totalLimit" }
    }
  },

  {
    $project: {
      _id: 0,
      ciudad: "$_id",
      nombre: 1,
      totalLimit: 1
    }
  }
])

// Top 10 transacciones últimos 6 meses
db.transactions.aggregate([
  { $unwind: "$transactions" },

  {
    $sort: { "transactions.date": -1 }
  },

  { $limit: 10 },

  {
    $lookup: {
      from: "customers",
      localField: "account_id",
      foreignField: "accounts",
      as: "customer"
    }
  },

  { $unwind: "$customer" },

  {
    $project: {
      _id: 0,
      nombre: "$customer.name",
      monto: "$transactions.amount",
      fecha: "$transactions.date",
      tipo: "$transactions.transaction_code"
    }
  }
])

// Variación porcentual
db.transactions.aggregate([
  {
    $project: {
      account_id: 1,
      primeraFecha: { $min: "$transactions.date" },
      ultimaFecha: { $max: "$transactions.date" },
      transacciones: "$transactions"
    }
  },
  {
    $project: {
      account_id: 1,
      primera: {
        $first: {
          $filter: {
            input: "$transacciones",
            as: "t",
            cond: { $eq: ["$$t.date", "$primeraFecha"] }
          }
        }
      },
      ultima: {
        $first: {
          $filter: {
            input: "$transacciones",
            as: "t",
            cond: { $eq: ["$$t.date", "$ultimaFecha"] }
          }
        }
      },
      total: { $size: "$transacciones" }
    }
  },
  {
    $match: { total: { $gte: 2 } }
  },
  {
    $project: {
      account_id: 1,
      variacionPorcentual: {
        $multiply: [
          {
            $divide: [
              { $subtract: ["$ultima.amount", "$primera.amount"] },
              "$primera.amount"
            ]
          },
          100
        ]
      }
    }
  }
])


// Agrupar por mes y tipo
db.transactions.aggregate([
  { $unwind: "$transactions" },

  {
    $group: {
      _id: {
        mes: { $month: "$transactions.date" },
        tipo: "$transactions.transaction_code"
      },
      total: { $sum: "$transactions.amount" },
      promedio: { $avg: "$transactions.amount" }
    }
  }
])

// Clientes sin transacciones
db.customers.aggregate([
  {
    $lookup: {
      from: "transactions",
      localField: "accounts",
      foreignField: "account_id",
      as: "transaction_docs"
    }
  },
  {
    $addFields: {
      totalTransactionDocs: { $size: "$transaction_docs" }
    }
  },
  {
    $match: {
      totalTransactionDocs: 0
    }
  },
  {
    $project: {
      _id: 1,
      name: 1,
      email: 1,
      accounts: 1
    }
  },
  {
    $out: "inactive_customers"
  }
])

// account_summaries
db.accounts.aggregate([
  { $unwind: "$products" },

  {
    $group: {
      _id: "$products",
      total_accounts: { $sum: 1 },
      average_balance: { $avg: "$limit" }
    }
  },
  {
    $project: {
      _id: 0,
      account_type: "$_id",
      total_accounts: 1,
      average_balance: { $round: ["$average_balance", 2] }
    }
  },
  {
    $out: "account_summaries"
  }
])

// high_value_customers
db.accounts.aggregate([
  {
    $lookup: {
      from: "customers",
      localField: "account_id",
      foreignField: "accounts",
      as: "customer"
    }
  },
  { $unwind: "$customer" },

  {
    $lookup: {
      from: "transactions",
      localField: "account_id",
      foreignField: "account_id",
      as: "transaction_doc"
    }
  },

  {
    $addFields: {
      transactionCount: {
        $sum: {
          $map: {
            input: "$transaction_doc",
            as: "t",
            in: { $size: "$$t.transactions" }
          }
        }
      }
    }
  },

  {
    $group: {
      _id: "$customer._id",
      name: { $first: "$customer.name" },
      email: { $first: "$customer.email" },
      total_balance: { $sum: "$limit" },
      total_transactions: { $sum: "$transactionCount" }
    }
  },

  {
    $match: {
      total_balance: { $gt: 30000 },
      total_transactions: { $gt: 5 }
    }
  },

  {
    $project: {
      _id: 0,
      name: 1,
      email: 1,
      total_balance: 1,
      total_transactions: 1
    }
  },

  {
    $out: "high_value_customers"
  }
])

// Promedio mensual y clasificación
db.transactions.aggregate([
  { $unwind: "$transactions" },

  {
    $group: {
      _id: {
        account: "$account_id",
        mes: { $month: "$transactions.date" }
      },
      totalMes: { $sum: 1 }
    }
  },

  {
    $group: {
      _id: "$_id.account",
      promedioMensual: { $avg: "$totalMes" }
    }
  },

  {
    $project: {
      promedioMensual: { $round: ["$promedioMensual", 1] },
      categoria: {
        $switch: {
          branches: [
            { case: { $lt: ["$promedioMensual", 2] }, then: "infrequent" },
            {
              case: {
                $and: [
                  { $gte: ["$promedioMensual", 2] },
                  { $lte: ["$promedioMensual", 5] }
                ]
              },
              then: "regular"
            }
          ],
          default: "frequent"
        }
      }
    }
  }
])
