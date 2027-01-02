const express = require('express');
const { UniqueConstraintError } = require('sequelize');
const { KeyValue } = require('./models');

const apiRouter = express.Router();

const isValidKey = (key) => typeof key === 'string' && key.length > 0 && key.length <= 255;
const isValidValue = (value) => typeof value === 'string';

// Every key-value pair, sorted by key.
apiRouter.get('/kv', async (req, res, next) => {
  try {
    const pairs = await KeyValue.findAll({ order: [['key', 'ASC']] });
    res.json({ data: pairs });
  } catch (error) {
    next(error); // Express 4 doesn't catch a rejected promise on its own
  }
});

// One pair, or 404.
apiRouter.get('/kv/:key', async (req, res, next) => {
  try {
    const { key } = req.params;
    const pair = await KeyValue.findOne({ where: { key } });

    if (!pair) {
      return res.status(404).json({ error: 'Key not found' });
    }
    res.json({ data: pair });
  } catch (error) {
    next(error);
  }
});

// Create a pair: 201, or 409 if the key is taken.
apiRouter.post('/kv', async (req, res, next) => {
  try {
    const { key, value } = req.body;

    if (!isValidKey(key) || !isValidValue(value)) {
      return res
        .status(400)
        .json({ error: 'Both key (1 to 255 characters) and value are required, as strings' });
    }

    const pair = await KeyValue.create({ key, value });
    res.status(201).json({ data: pair });
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      return res.status(409).json({ error: 'Key already exists' });
    }
    next(error);
  }
});

// Change the value of an existing key, or 404.
apiRouter.put('/kv/:key', async (req, res, next) => {
  try {
    const { key } = req.params;
    const { value } = req.body;

    if (!isValidValue(value)) {
      return res.status(400).json({ error: 'value is required, as a string' });
    }

    const [updatedCount, updatedPairs] = await KeyValue.update(
      { value },
      { where: { key }, returning: true }
    );

    if (updatedCount === 0) {
      return res.status(404).json({ error: 'Key not found' });
    }
    res.json({ data: updatedPairs[0] });
  } catch (error) {
    next(error);
  }
});

// Delete a pair: 204 with no body, or 404.
apiRouter.delete('/kv/:key', async (req, res, next) => {
  try {
    const { key } = req.params;
    const deletedCount = await KeyValue.destroy({ where: { key } });

    if (deletedCount === 0) {
      return res.status(404).json({ error: 'Key not found' });
    }
    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
});

module.exports = { apiRouter };
