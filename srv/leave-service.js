const cds = require('@sap/cds');
const { SELECT, UPDATE } = cds;
const LOG = cds.log('leave-service');

module.exports = cds.service.impl(async function () {

    const { LeaveRequests, EmployeeLeaveBalance } = this.entities;

    this.before('READ', 'LeaveRequests', async (req) => {

    // HR_Admin → Full access
    if (req.user.is('HR_Admin')) {
        return;
    }

    const userEmail = req.user.attr.email;

    const userEmployee = await SELECT.one
        .from('empowerleave.db.Employee')
        .where({ email: userEmail });

    if (!userEmployee) {

    LOG.error(`Access denied. No employee record mapped for user ${userEmail}`);

    return req.error({
        code: 'EMPLOYEE_MAPPING_NOT_FOUND',
        message: 'No employee profile is linked to the current user. Please contact HR administrator.',
        status: 403
    });
    }

    // If only Employee (not Manager)
    if (req.user.is('Employee') && !req.user.is('Manager')) {

        req.query.where({ employee_ID: userEmployee.ID });
        return;
    }

    // If Manager
    if (req.user.is('Manager')) {

        LOG.info(`Applying team-based filtering for manager ${userEmployee.ID}`);

        // Get team members
        const teamMembers = await SELECT
            .from('empowerleave.db.Employee')
            .where({ manager_ID: userEmployee.ID });

        const teamIDs = teamMembers.map(emp => emp.ID);

        // Include manager's own ID
        teamIDs.push(userEmployee.ID);

        req.query.where({ employee_ID: { in: teamIDs } });
    }

    });
    
    this.before('CREATE', 'LeaveRequests', async (req) => {

    const { leaveType_ID, startDate, endDate, attachment } = req.data;

    const leaveType = await SELECT.one.from('empowerleave.db.LeaveType')
        .where({ ID: leaveType_ID });

    if (!leaveType) return;

    const start = new Date(startDate);
    const end = new Date(endDate);
    const diffTime = end - start;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

    if (leaveType.name === 'Sick' && diffDays > 2 && !attachment) {

    LOG.warn(`Medical certificate missing for Sick Leave > 2 days`);

    return req.error({
        code: 'MED_CERT_REQUIRED',
        message: 'Medical certificate attachment is mandatory for Sick Leave exceeding 2 days.',
        target: 'attachment',
        status: 400
    });
    }
    });
    // =========================
    // GLOBAL REQUEST LOGGING
    // =========================
    this.before('*', async (req) => {
        LOG.info(`[REQUEST] ${req.method} ${req.path} at ${new Date().toISOString()}`);

        if (req.data && Object.keys(req.data).length > 0) {
            LOG.info(`[PAYLOAD] ${JSON.stringify(req.data)}`);
        }
    });

    // =========================
    // GLOBAL RESPONSE LOGGING
    // =========================
    this.after('*', async (data, req) => {
        LOG.info(`[RESPONSE] ${req.method} ${req.path} completed`);
    });

    // =========================
    // GLOBAL ERROR LOGGING
    // =========================
    this.on('error', (err, req) => {
        LOG.error(`[ERROR] ${req.method} ${req.path} -> ${err.message}`);
    });

    // Employee CANCEL Request
    this.on('cancel', 'LeaveRequests', async (req) => {

    const requestID = req.params[0].ID;
    const userEmail = req.user.attr.email;

    LOG.info(`Cancel triggered for ${requestID} by user ${userEmail}`);

    // 1 Fetch Leave Request
    const request = await SELECT.one.from(LeaveRequests).where({ ID: requestID });

    if (!request) {
        LOG.error(`Cancel failed. Request not found: ${requestID}`);
        return req.error({
            code: 'REQUEST_NOT_FOUND',
            message: 'Leave request not found.',
            status: 404
        });
    }

    // 2 Check status
    if (request.status !== 'Pending') {
        LOG.warn(`Cancel attempt on non-pending request ${requestID}`);
        return req.error({
            code: 'INVALID_STATUS',
            message: 'Only pending leave requests can be cancelled.',
            status: 400
        });
    }

    // 3 Validate ownership
    const employee = await SELECT.one
        .from('empowerleave.db.Employee')
        .where({ email: userEmail });

    if (!employee || employee.ID !== request.employee_ID) {
        LOG.error(`Unauthorized cancel attempt by ${userEmail}`);
        return req.error({
            code: 'UNAUTHORIZED_CANCEL',
            message: 'You are not authorized to cancel this leave request.',
            status: 403
        });
    }

    // 4 Update status
    await UPDATE(LeaveRequests)
        .set({ status: 'Cancelled' })
        .where({ ID: requestID });

    LOG.info(`Leave request ${requestID} cancelled successfully`);

    return {
        message: 'Leave request cancelled successfully.'
    };
    });

    // =========================
    // APPROVE ACTION
    // =========================
    this.on('approve', 'LeaveRequests', async (req) => {

    const requestID = req.params[0].ID;
    LOG.info(`Approve triggered for ${requestID}`);

    const request = await SELECT.one.from(LeaveRequests).where({ ID: requestID });

    if (!request) {
        LOG.error(`Request not found: ${requestID}`);
        return req.error(404, 'Leave request not found');
    }

    if (request.status !== 'Pending') {
        LOG.warn(`Attempt to approve non-pending request ${requestID}`);
        return req.error(400, 'Only pending requests can be approved');
    }

    const start = new Date(request.startDate);
    const end = new Date(request.endDate);
    const diffTime = end - start;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

    // Step 1: Fetch balance explicitly
    const balance = await SELECT.one.from(EmployeeLeaveBalance)
        .where({
            employee_ID: request.employee_ID,
            leaveType_ID: request.leaveType_ID
        });

    if (!balance) {
        LOG.error(`Balance record not found for employee ${request.employee_ID}`);
        return req.error(400, 'Leave balance record not found');
    }

    // Step 2: Validate sufficient days
    if (balance.remainingDays < diffDays) {
        LOG.warn(`Insufficient balance for employee ${request.employee_ID}`);
        return req.error(400, 'Insufficient leave balance');
    }

    // Step 3: Deduct safely
    await UPDATE(EmployeeLeaveBalance)
        .set({ remainingDays: balance.remainingDays - diffDays })
        .where({ ID: balance.ID });

    // Step 4: Update request status
    await UPDATE(LeaveRequests)
        .set({ status: 'Approved' })
        .where({ ID: requestID });

    LOG.info(`Leave approved successfully for ${requestID}`);

    return { message: 'Leave request approved successfully' };
    });

    // =========================
    // REJECT ACTION
    // =========================
    this.on('reject', 'LeaveRequests', async (req) => {

        const requestID = req.params[0].ID;
        LOG.info(`Reject triggered for ${requestID}`);

        const request = await SELECT.one.from(LeaveRequests).where({ ID: requestID });

        if (!request) {
            LOG.error(`Request not found: ${requestID}`);
            return req.error({
                code: 'REQUEST_NOT_FOUND',
                message: 'Leave request not found',
                status: 404
            });
        }

        if (request.status !== 'Pending') {
            LOG.warn(`Attempt to reject non-pending request ${requestID}`);
            return req.error({
                code: 'INVALID_STATUS',
                message: 'Only pending requests can be rejected',
                status: 400
            });
        }

        await UPDATE(LeaveRequests)
            .set({
                status: 'Rejected',
                managerComment: req.data.comment || null
            })
            .where({ ID: requestID });

        LOG.info(`Leave rejected successfully for ${requestID}`);

        return {
            message: 'Leave request rejected successfully'
        };
    });

});