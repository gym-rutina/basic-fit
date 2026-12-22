#!/usr/bin/env node

/**
 * Validation script for BasicFit Equipment Catalog + gym directory.
 *
 * I/O shell only: reads data/*.json, hands the parsed data to the pure validators
 * in scripts/lib/data-validators.js (tech-plan D13 — hand-rolled by design; ajv
 * migration is gym-directory-and-catalog#DD-011, deferred deliberately) and prints the report.
 */

const fs = require('fs');
const path = require('path');
const {
  validateSchema,
  validateGyms,
  validateGymsSize,
  validateClubEquipment,
  validateClubEquipmentSize,
} = require('./lib/data-validators.js');

function validate() {
  const dataPath = path.join(__dirname, '..', 'data', 'equipment.json');
  const schemaPath = path.join(__dirname, '..', 'data', 'schema', 'equipment.schema.json');
  const gymsDir = path.join(__dirname, '..', 'data', 'gyms');

  console.log('Validating BasicFit Equipment Catalog...\n');

  let data;
  try {
    const dataContent = fs.readFileSync(dataPath, 'utf8');
    data = JSON.parse(dataContent);
    console.log(`✓ Read equipment.json (${data.equipment.length} items)`);
  } catch (error) {
    console.error(`✗ Error reading equipment.json: ${error.message}`);
    process.exit(1);
  }

  let schema;
  try {
    const schemaContent = fs.readFileSync(schemaPath, 'utf8');
    schema = JSON.parse(schemaContent);
    console.log('✓ Read equipment.schema.json');
  } catch (error) {
    console.error(`✗ Error reading schema: ${error.message}`);
    process.exit(1);
  }

  console.log('\nValidating equipment data structure...');
  let errors = validateSchema(data, schema);

  // R1.9 — validate the gym directory too, when it exists. Build A does not
  // ship data/gyms/ yet (it is produced by actually running scripts/scrape-gyms.js
  // against the live storefront), so this step degrades gracefully rather
  // than failing when the directory is absent.
  const indexPath = path.join(gymsDir, 'index.json');
  let clubIds = null; // stays null when the directory is absent — club check skipped
  if (fs.existsSync(indexPath)) {
    console.log('\nValidating gym directory...');
    const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    const files = {};
    const fileSizes = { 'index.json': fs.statSync(indexPath).size };
    for (const country of index.countries || []) {
      const filePath = path.join(gymsDir, country.file);
      if (fs.existsSync(filePath)) {
        files[country.code] = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        fileSizes[country.file] = fs.statSync(filePath).size;
      }
    }
    const gymErrors = validateGyms(index, files).concat(validateGymsSize(fileSizes));
    errors = errors.concat(gymErrors);
    clubIds = new Set();
    for (const countryFile of Object.values(files)) {
      for (const club of countryFile.clubs || []) clubIds.add(club.id);
    }
    console.log(`✓ Read data/gyms/ (${index.countries?.length ?? 0} countries)`);
  } else {
    console.log('\n(data/gyms/ not present — skipping directory validation)');
  }

  // club-equipment-reporting AC10/AC11 — the team-merged per-club defaults.
  const clubEquipmentPath = path.join(__dirname, '..', 'data', 'club-equipment.json');
  console.log('\nValidating club equipment defaults...');
  if (fs.existsSync(clubEquipmentPath)) {
    let clubEquipment;
    try {
      clubEquipment = JSON.parse(fs.readFileSync(clubEquipmentPath, 'utf8'));
    } catch (error) {
      errors.push(`data/club-equipment.json is not valid JSON: ${error.message}`);
    }
    if (clubEquipment !== undefined) {
      const equipmentIds = new Set((data.equipment || []).map((item) => item.id));
      errors = errors
        .concat(validateClubEquipment(clubEquipment, { equipmentIds, clubIds }))
        .concat(validateClubEquipmentSize(fs.statSync(clubEquipmentPath).size));
      const clubCount = Object.keys((clubEquipment && clubEquipment.clubs) || {}).length;
      console.log(`✓ Read data/club-equipment.json (${clubCount} clubs)`);
    }
  } else {
    errors.push('data/club-equipment.json is missing — it ships with the app (an empty file is valid)');
  }

  if (errors.length === 0) {
    console.log('\n✓ All validations passed!\n');
    console.log(`Summary:`);
    console.log(`  - Total equipment: ${data.equipment.length}`);
    console.log(`  - Languages: ${data.metadata.languages.join(', ')}`);
    console.log(`  - Last updated: ${data.metadata.lastUpdated}`);

    const categories = {};
    data.equipment.forEach((item) => {
      categories[item.category] = (categories[item.category] || 0) + 1;
    });
    console.log(`  - Categories:`);
    Object.entries(categories).forEach(([cat, count]) => {
      console.log(`    • ${cat}: ${count}`);
    });

    return 0;
  } else {
    console.error(`\n✗ Validation failed with ${errors.length} error(s):\n`);
    errors.forEach((error, index) => {
      console.error(`  ${index + 1}. ${error}`);
    });
    return 1;
  }
}

if (require.main === module) {
  const exitCode = validate();
  process.exit(exitCode);
}

module.exports = { validate };
